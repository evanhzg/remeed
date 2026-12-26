import { AmountField } from '@/components/AmountField';
import { NamePill } from '@/components/People';
import { amountOf, RULES } from '@/lib/input';
import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Paged } from '@/components/Flow';
import { BoxRestock } from '@/components/BoxRestock';
import { useNoteSeen } from '@/components/CircleSeen';
import { MoveBy } from '@/components/Household';
import { cardInfo } from '@/components/ItemCard';
import { SendToHost, StockTrouble } from '@/components/SharedStock';
import { Body, Button, Card, Eyebrow, goBack, Mono, Muted, PageHeader, Pill, Ring, Row, Screen, Stepper, Title } from '@/components/ui';
import { space } from '@/constants/theme';
import { threadKey, threadPath } from '@/lib/circle';
import { longDay } from '@/lib/careFormat';
import { sharedMoves, useNames, useSharedStock } from '@/lib/householdApi';
import { thh } from '@/lib/householdText';
import { num, t, tcircle, tName, tpk, unitFor } from '@/lib/i18n';
import { boxWord } from '@/lib/packs';
import { resolveItem } from '@/lib/itemTypes';
import { fill } from '@/lib/predict';
import { tscan } from '@/lib/scanText';
import { tseen } from '@/lib/seenText';
import type { Move } from '@/lib/store';

const HISTORY_FIRST = 3;
const HISTORY_PAGE = 20;
const NO_HISTORY = { asked: 0, moves: [] };
const back = () => goBack('/stock');
const amount = (s: string) => amountOf(s) ?? null;

/** One item of someone else's stock: how much is left, who changed it, and for an editor what they may change. */
export function SharedItem({ owner, id, me }: { owner: string; id: string; me?: string }) {
  if (!me) {
    return (
      <Screen>
        <PageHeader back onClose={back} />
        <Muted>{tcircle.signInFirst}</Muted>
      </Screen>
    );
  }
  return <Signed owner={owner} id={id} me={me} />;
}

function Signed({ owner, id, me }: { owner: string; id: string; me: string }) {
  const stock = useSharedStock(owner, me);
  const { editor } = stock;
  const item = stock.items.find((i) => i.id === id);
  // Kept with how many were asked for: "full" only means something against that.
  const [{ asked, moves }, setHistory] = useState<{ asked: number; moves: Move[] }>(NO_HISTORY);
  const turn = useRef(0);
  const who = useNames(moves.map((m) => m.by));
  const qty = item?.qty;
  const ready = stock.status === 'ready';
  const told = useNoteSeen(owner, me, ['stock'], ready);
  // Only what the screen shows and one page ahead: this is read again after every change.
  const [limit, setLimit] = useState(HISTORY_FIRST + HISTORY_PAGE);
  const history = useCallback(() => {
    // An answer overtaken by a later question is dropped.
    const mine = ++turn.current;
    const keep = (rows: Move[]) => void (mine === turn.current && setHistory({ asked: limit, moves: rows }));
    return sharedMoves(owner, id, limit).then(keep, () => keep([]));
  }, [owner, id, limit]);
  // Read again whenever the quantity changed, here or elsewhere.
  useEffect(() => {
    if (!ready) return setHistory(NO_HISTORY);
    const timer = setTimeout(() => void history(), 300);
    return () => clearTimeout(timer);
  }, [ready, qty, history]);

  const [count, setCount] = useState('');
  const [min, setMin] = useState('');
  const [saved, setSaved] = useState(false);
  const minQty = item?.minQty;
  useEffect(() => setCount(qty === undefined ? '' : num(qty)), [qty]);
  useEffect(() => setMin(minQty === undefined ? '' : num(minQty)), [minQty]);

  const header = (
    <PageHeader
      back
      onClose={back}
      right={item ? <Button variant="ghost" icon="chatbubbles-outline" accessibilityLabel={tcircle.discussion} onPress={() => router.push(threadPath(owner, threadKey('item', id), tName(item.name)) as Href)} /> : undefined}
    />
  );
  if (!item) {
    return (
      <Screen>
        {header}
        <StockTrouble stock={stock} />
        {ready ? <Body testID="stock-state">{thh.gone}</Body> : null}
      </Screen>
    );
  }

  const name = stock.name || tcircle.someone;
  const info = cardInfo(item, [], stock.moves);
  const about = [[item.brand, item.variant].filter(Boolean).join(' · '), item.category, item.box ? tpk.boxOf(boxWord(item.box.label, 1, tpk.words), item.box.size, item.unit) : '', item.expiresAt ? tscan.expiry(longDay(item.expiresAt)) : ''].filter(Boolean);
  const [n, m] = [amount(count), amount(min)];
  const save = async () => {
    setSaved(false);
    const done = [n !== null && n !== item.qty ? await stock.change(id, Math.round((n - item.qty) * 1000) / 1000, { reason: 'correct' }) : true, m !== null && m !== item.minQty ? await stock.edit(id, { minQty: m }) : true];
    setSaved(done.every(Boolean));
  };

  return (
    <Screen>
      {header}
      <Row style={{ flexWrap: 'wrap', gap: space.lg }}>
        <Ring value={fill(resolveItem(item, [], stock.moves, Date.now()))} level={info.level} icon={item.icon} sizePx={72} />
        <View style={{ flex: 1, minWidth: 200, gap: space.sm }}>
          <Eyebrow>{thh.at(name)}</Eyebrow>
          <Title>{tName(item.name)}</Title>
          {item.for ? <NamePill tag={item.for} /> : null}
          <Pill text={info.pill} level={info.level} />
        </View>
      </Row>
      <StockTrouble stock={stock} />
      {info.estimate ? <Muted testID="estimate">{info.estimate}</Muted> : null}
      {about.map((line) => (
        <Muted key={line}>{line}</Muted>
      ))}

      {editor ? (
        <>
          <Row style={{ flexWrap: 'wrap' }}>
            <Stepper name={tName(item.name)} value={num(item.qty)} unit={item.unit} onMinus={() => void stock.change(id, -1)} onPlus={() => void stock.change(id, 1)} onSet={(n) => n !== item.qty && void stock.change(id, Math.round((n - item.qty) * 1000) / 1000, { reason: 'correct' })} lastCount={!!info.estimate} />
          </Row>
          <BoxRestock item={item} onAdd={(delta, boxes) => void stock.change(id, delta, { boxes })} />
          <Row>
            <SendToHost stock={stock} item={item} />
          </Row>
          <Card style={{ gap: space.md }}>
            <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <AmountField label={`${thh.count} (${item.unit})`} value={count} onChangeText={(v) => (setCount(v), setSaved(false))} rule={RULES.stock} />
              <AmountField label={thh.threshold} value={min} onChangeText={(v) => (setMin(v), setSaved(false))} rule={RULES.stock} />
            </Row>
            <Muted style={{ fontSize: 13 }}>{thh.thresholdHint}</Muted>
            <Row>
              <Button compact icon="checkmark" label={thh.save} disabled={n === null || m === null || (n === item.qty && m === item.minQty)} onPress={() => void save()} />
              {saved ? <Muted role="status">{thh.saved}</Muted> : null}
            </Row>
          </Card>
        </>
      ) : (
        <>
          <Mono style={{ fontSize: 28 }} testID="shared-qty">{`${num(item.qty)} ${unitFor(item.qty, item.unit)}`}</Mono>
          <Muted>{thh.viewOnly}</Muted>
        </>
      )}

      {told ? <Muted style={{ fontSize: 13 }}>{tseen.told(name)}</Muted> : null}
      {moves.length > 0 && (
        <View style={{ gap: space.sm }}>
          <Eyebrow>{t.history}</Eyebrow>
          <Card style={{ gap: space.sm }}>
            <Paged items={moves} first={HISTORY_FIRST} page={HISTORY_PAGE} full={moves.length >= asked} onMore={(shown) => setLimit((l) => Math.max(l, shown + HISTORY_PAGE))}>
              {(mv) => <MoveBy key={mv.id} move={mv} item={item} name={mv.by === me ? thh.you : mv.by ? who[mv.by] : name} />}
            </Paged>
          </Card>
        </View>
      )}
    </Screen>
  );
}
