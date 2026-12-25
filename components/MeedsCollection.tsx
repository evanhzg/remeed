import { type Href, router, useFocusEffect } from 'expo-router';
import { useCallback, useId, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Defs, G, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useColorScheme } from '@/components/useColorScheme';
import { Backdrop } from '@/components/Backdrop';
import { MeedMark } from '@/components/MeedMark';
import { Body, Button, Card, Eyebrow, Mono, Muted, pressedState, usePalette } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { setPreview, useDesignStore, useLook } from '@/lib/designStore';
import { t } from '@/lib/i18n';
import { haloHexes, isOpened, MOTIFS, PIECE_COST, PIECE_KINDS, type PieceId, type PieceKind, pieceOf, PIECES, TILE } from '@/lib/pieces';
import { openPieceNow, useBalance, useOpened, wear } from '@/lib/meedsStore';
import { tpi } from '@/lib/piecesText';

type Tried = Partial<Record<PieceKind, string | null>>;
const ALL = PIECE_KINDS.reduce((n, k) => n + PIECES[k].length, 0);

/** With remeed design: what meeds open, for good. An unopened piece is tried on the whole app until the page is left. */
export function MeedsCollection() {
  const c = usePalette();
  const have = useBalance();
  const pieces = useOpened();
  const extra = useDesignStore((s) => s.extra);
  const look = useLook();
  const [tried, setTried] = useState<Tried>({});
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  // Leaving the page, by any way, puts the kept look back.
  useFocusEffect(useCallback(() => () => {
    setPreview(null);
    setTried({});
  }, []));

  const show = (next: Tried) => {
    setFailed(false);
    setTried(next);
    setPreview(Object.keys(next).length ? { look, extra: { ...useDesignStore.getState().extra, ...next } } : null);
  };
  const without = (kind: PieceKind): Tried => Object.fromEntries(Object.entries(tried).filter(([k]) => k !== kind));
  const pick = (kind: PieceKind, id: PieceId | null) => {
    if (id && !isOpened(pieces, id)) return show({ ...tried, [kind]: id });
    wear(kind, id);
    show(without(kind));
  };
  const open = async (kind: PieceKind, id: PieceId) => {
    setBusy(true);
    setFailed(false);
    const r = await openPieceNow(kind, id).catch(() => 'offline' as const);
    setBusy(false);
    if (r === 'ok') show(without(kind));
    else setFailed(true);
  };

  return (
    <Card testID="meeds-collection" style={{ gap: space.xl }}>
      <View style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <Eyebrow>{tpi.title}</Eyebrow>
          </View>
          <Mono style={{ fontSize: 13 }}>{tpi.opened(PIECE_KINDS.reduce((n, k) => n + PIECES[k].filter((id) => isOpened(pieces, id)).length, 0), ALL)}</Mono>
        </View>
        <Muted style={{ fontSize: 14 }}>{tpi.hint}</Muted>
      </View>
      {PIECE_KINDS.map((kind) => {
        const worn = pieceOf(kind, extra?.[kind]);
        const trying = pieceOf(kind, tried[kind]);
        const on = trying ?? worn;
        const cost = PIECE_COST[kind];
        return (
          <View key={kind} testID={`pieces-${kind}`} style={{ gap: space.md }}>
            <Body style={{ fontFamily: font.textMedium }}>{tpi.kinds[kind]}</Body>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -space.xs, rowGap: space.md }}>
              {([null, ...PIECES[kind]] as (PieceId | null)[]).map((id) => (
                <Piece
                  key={id ?? 'usual'}
                  kind={kind}
                  id={id}
                  on={on === id}
                  state={id === null ? '' : isOpened(pieces, id) ? tpi.yours : tpi.costs(cost)}
                  onPress={() => pick(kind, id)}
                />
              ))}
            </View>
            {trying ? (
              <View aria-live="polite" style={{ gap: space.sm }}>
                {/* The page's cards hide most of what is behind them: here it is in the open. */}
                <View aria-hidden testID="piece-sample" style={{ height: 150, borderRadius: radius.lg, borderWidth: 1, borderColor: c.lineDefault, backgroundColor: c.bg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  <Backdrop sample />
                  {kind === 'mark' ? <MeedMark size={72} /> : null}
                </View>
                <Muted style={{ fontSize: 14 }}>{tpi.trying(tpi.names[trying])}</Muted>
                <Button label={tpi.open(tpi.names[trying], cost)} disabled={busy || have < cost} onPress={() => void open(kind, trying)} />
                {failed ? <Body style={{ fontSize: 14, color: c.danger }}>{tpi.offline}</Body> : null}
                {have < cost ? <Muted style={{ fontSize: 13 }}>{tpi.missing(cost - have)}</Muted> : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <View style={{ gap: space.sm }}>
        <Muted style={{ fontSize: 14 }}>{tpi.allLooks}</Muted>
        <Button compact variant="ghost" icon="color-palette-outline" label={t.meeds.adjust} onPress={() => router.push('/design' as Href)} style={{ alignSelf: 'flex-start' }} />
      </View>
    </Card>
  );
}

function Piece({ kind, id, on, state, onPress }: { kind: PieceKind; id: PieceId | null; on: boolean; state: string; onPress: () => void }) {
  const c = usePalette();
  const name = id ? tpi.names[id] : tpi.usual;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={state ? `${name}, ${state}` : name} {...pressedState(on)} onPress={onPress} style={{ width: '25%', alignItems: 'center', gap: 4 }}>
      <View style={{ padding: 3, borderRadius: radius.md + 5, borderWidth: 2, borderColor: on ? c.accentText : 'transparent' }}>
        <View aria-hidden style={{ width: 62, height: 54, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: c.lineDefault, backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }}>
          <Swatch kind={kind} id={id} />
        </View>
      </View>
      <Body numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, fontFamily: on ? font.textMedium : font.text, color: on ? c.accentText : c.ink2 }}>{name}</Body>
      {state ? <Muted style={{ fontSize: 13, lineHeight: 16 }}>{state}</Muted> : null}
    </Pressable>
  );
}

function Swatch({ kind, id }: { kind: PieceKind; id: PieceId | null }) {
  const c = usePalette();
  const mode = useColorScheme() === 'dark' ? 'dark' : 'light';
  const uid = useId().replace(/[^\w-]/g, '');
  if (kind === 'mark') return <MeedMark size={30} shape={pieceOf('mark', id) ?? 'etoile'} />;
  const motif = kind === 'motif' ? pieceOf('motif', id) : null;
  if (motif) {
    const { d, line } = MOTIFS[motif];
    const paint = line ? { fill: 'none', stroke: c.accentText, strokeWidth: 1.5, strokeLinecap: 'round' as const } : { fill: c.accentText };
    return (
      <Svg width={76} height={60} opacity={0.45}>
        {[0, TILE].map((x) => [0, TILE].map((y) => <G key={`${x} ${y}`} transform={`translate(${x}, ${y})`}><Path d={d} {...paint} /></G>))}
      </Svg>
    );
  }
  const halo = kind === 'halo' ? pieceOf('halo', id) : null;
  if (!halo) return null;
  const at = [['100%', '0%'], ['0%', '100%'], ['0%', '0%']];
  return (
    <Svg width={76} height={60}>
      <Defs>
        {haloHexes(halo, mode).map((hex, i) => (
          <RadialGradient key={i} id={`${uid}${i}`} cx={at[i][0]} cy={at[i][1]} rx="85%" ry="85%">
            <Stop offset="0" stopColor={hex} stopOpacity={0.75} />
            <Stop offset="1" stopColor={hex} stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      {at.map((_, i) => <Rect key={i} width="100%" height="100%" fill={`url(#${uid}${i})`} />)}
    </Svg>
  );
}
