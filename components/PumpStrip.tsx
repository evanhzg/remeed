import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, type IconName, Mono, Muted, Ring, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { useCgm } from '@/lib/cgmStore';
import { colon, num, tcl } from '@/lib/i18n';
import type { Level } from '@/lib/predict';

export type PumpFact = {
  key: 'suspended' | 'reservoir' | 'battery' | 'sensor' | 'iob';
  label: string;
  /** In full, for a row or a screen reader; `short` goes under the icon. */
  value: string;
  short: string;
  icon: IconName;
  /** How full, 0 to 1; none for what has no "full" (active insulin). */
  fill?: number;
  level: Level;
};

/** A 780G reservoir holds 300 U; its sensors last 7 days. */
const RESERVOIR = 300;
const SENSOR_HOURS = 168;
const levelOf = (value: number, soon: number, now: number): Level => (value <= now ? 'now' : value <= soon ? 'soon' : 'ok');

/** Pump and sensor facts from the last CareLink read. */
export function usePumpFacts(): PumpFact[] {
  const s = useCgm((x) => x.status);
  if (!s || s.status !== 'connected') return [];
  const out: PumpFact[] = [];
  if (s.pumpSuspended) out.push({ key: 'suspended', label: tcl.suspended, value: '⏸', short: 'Stop', icon: 'pause', level: 'now', fill: 1 });
  if (s.reservoirUnits !== undefined) {
    const v = `${num(Math.round(s.reservoirUnits))} U`;
    out.push({ key: 'reservoir', label: tcl.reservoir, value: v, short: v, icon: 'flask', fill: s.reservoirUnits / RESERVOIR, level: levelOf(s.reservoirUnits, 30, 10) });
  }
  if (s.pumpBatteryPercent !== undefined) {
    const p = s.pumpBatteryPercent;
    out.push({ key: 'battery', label: tcl.battery, value: `${p} %`, short: `${p} %`, icon: p > 60 ? 'battery-full' : p > 20 ? 'battery-half' : 'battery-dead', fill: p / 100, level: levelOf(p, 25, 10) });
  }
  if (s.sensorHoursLeft !== undefined) {
    const h = Math.round(s.sensorHoursLeft);
    out.push({ key: 'sensor', label: tcl.sensor, value: tcl.sensorLeft(h), short: tcl.sensorShort(h), icon: 'pulse', fill: h / SENSOR_HOURS, level: levelOf(h, 24, 3) });
  }
  if (s.activeInsulin !== undefined) {
    const v = `${num(Math.round(s.activeInsulin * 10) / 10)} U`;
    out.push({ key: 'iob', label: tcl.iob, value: v, short: v, icon: 'eyedrop', level: 'ok' });
  }
  return out;
}

const RING = 44;

/** The pump at a glance, under the curve: an icon in a gauge for each fact. A tap says what it is. */
export function PumpStrip() {
  const c = usePalette();
  const facts = usePumpFacts();
  const [open, setOpen] = useState<PumpFact['key'] | null>(null);
  if (!facts.length) return null;
  const told = facts.find((f) => f.key === open);
  return (
    <View testID="pump-strip" style={{ gap: space.xs, marginTop: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: c.line }}>
      <View style={{ flexDirection: 'row' }}>
        {facts.map((f) => (
          <Pressable
            key={f.key}
            accessibilityRole="button"
            accessibilityLabel={[f.label, f.key === 'suspended' ? '' : f.value].filter(Boolean).join(`${colon} `)}
            aria-expanded={f.key === open}
            onPress={() => setOpen(f.key === open ? null : f.key)}
            style={({ pressed }) => ({ flex: 1, minHeight: size.tap, alignItems: 'center', gap: 4, paddingVertical: space.xs, borderRadius: radius.md, backgroundColor: pressed || f.key === open ? c.bgMuted : 'transparent' })}>
            {f.fill === undefined ? (
              <View style={{ width: RING, height: RING, borderRadius: RING / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.accentSoft }}>
                <Icon name={f.icon} size={RING * 0.42} color={c.accentText} />
              </View>
            ) : (
              <Ring value={Math.min(1, Math.max(0, f.fill))} level={f.level} icon={f.icon} sizePx={RING} />
            )}
            <Mono numberOfLines={1} style={{ fontSize: 13, fontFamily: font.monoMedium }}>{f.short}</Mono>
          </Pressable>
        ))}
      </View>
      {told ? <Muted style={{ fontSize: 13, textAlign: 'center' }}>{told.key === 'suspended' ? told.label : `${told.label}${colon} ${told.value}`}</Muted> : null}
    </View>
  );
}
