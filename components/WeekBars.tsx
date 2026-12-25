import { View } from 'react-native';
import { Mono, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';
import { dateLocale } from '@/lib/i18n';

const H = 48;

/** The weekday's first letter, from a day key. */
const letter = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(dateLocale, { weekday: 'narrow' });

/**
 * Seven small bars, one a day, oldest first: a sober chart in the accent colour. A day without a
 * value keeps an empty track. `dots`: a filled or hollow dot a day instead (days closed).
 */
export function WeekBars({ days, values, max, label, dots }: { days: string[]; values: (number | boolean | null)[]; max?: number; label: string; dots?: boolean }) {
  const c = usePalette();
  return (
    <View accessible accessibilityLabel={label} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
      {days.map((d, i) => {
        const v = values[i];
        return (
          <View key={d} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            {dots ? (
              <View style={{ width: 14, height: 14, borderRadius: radius.pill, borderWidth: 2, borderColor: v ? c.accent : c.lineDefault, backgroundColor: v ? c.accent : 'transparent' }} />
            ) : (
              <View style={{ width: '100%', maxWidth: 22, height: H, borderRadius: 6, backgroundColor: c.bgMuted, justifyContent: 'flex-end', overflow: 'hidden' }}>
                {typeof v === 'number' ? <View style={{ height: Math.max(3, (H * Math.min(v, max ?? 100)) / (max ?? 100)), backgroundColor: c.accent, borderRadius: 6 }} /> : null}
              </View>
            )}
            <Mono style={{ fontSize: 13, color: c.muted }}>{letter(d)}</Mono>
          </View>
        );
      })}
    </View>
  );
}
