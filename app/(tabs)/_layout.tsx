import { router, Slot, usePathname } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, type DimensionValue, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Logo } from '@/components/Logo';
import { QuickAddSheet } from '@/components/QuickAdd';
import { Icon, Mono, useIsDesktop, usePalette, type IconName } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { t, tnav } from '@/lib/i18n';

const TABS: { href: '/' | '/stock' | '/plan' | '/follow'; label: string; icon: IconName; iconOn: IconName }[] = [
  { href: '/', label: t.today, icon: 'sunny-outline', iconOn: 'sunny' },
  { href: '/stock', label: t.stock, icon: 'cube-outline', iconOn: 'cube' },
  { href: '/plan', label: tnav.plan, icon: 'calendar-outline', iconOn: 'calendar' },
  { href: '/follow', label: t.follow, icon: 'pulse-outline', iconOn: 'pulse' },
];

/** Frosted bar on the web (content scrolls under it); react-native-web passes it through. */
const frost = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(1.4)', WebkitBackdropFilter: 'blur(18px) saturate(1.4)' } as object) : null;

export default function TabsLayout() {
  const c = usePalette();
  const desk = useIsDesktop();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [adding, setAdding] = useState(false);
  // The bar clears the iPhone home indicator; on web only CSS knows the inset.
  const barBottom =
    Platform.OS === 'web'
      ? (`max(env(safe-area-inset-bottom), ${space.sm}px)` as DimensionValue)
      : Math.max(insets.bottom, space.sm);
  const isOn = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));
  const sheet = <QuickAddSheet open={adding} onClose={() => setAdding(false)} />;

  if (desk) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
        <View accessibilityRole="tablist" style={[st.sidebar, { borderRightColor: c.line, backgroundColor: c.surface }]}>
          <View style={{ paddingHorizontal: space.md, paddingVertical: space.lg }}>
            <Logo />
          </View>
          {TABS.map((tab) => {
            const on = isOn(tab.href);
            return (
              <Pressable
                key={tab.href}
                accessibilityRole="tab"
                aria-selected={on}
                accessibilityState={{ selected: on }}
                onPress={() => router.navigate(tab.href)}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  st.side,
                  { backgroundColor: on ? c.accentSoft : hovered || pressed ? c.bgMuted : 'transparent' },
                ]}>
                <Icon name={on ? tab.iconOn : tab.icon} size={20} color={on ? c.accentText : c.ink2} />
                <Text style={{ fontFamily: on ? font.textSemi : font.text, fontSize: 15, color: on ? c.ink : c.ink2 }}>{tab.label}</Text>
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tnav.quickAdd}
            aria-haspopup="dialog"
            onPress={() => setAdding(true)}
            style={({ pressed }) => [st.sideAdd, { backgroundColor: pressed ? c.accentPress : c.accent, boxShadow: c.shadowAccent }]}>
            <Icon name="add" size={20} color={c.onAccent} />
            <Text style={{ fontFamily: font.textMedium, color: c.onAccent, fontSize: 15 }}>{tnav.quickTitle}</Text>
          </Pressable>
          <Mono style={{ fontSize: 11, color: c.muted, padding: space.md }}>v0.1 · local</Mono>
        </View>
        <View style={{ flex: 1 }}>
          <Slot />
        </View>
        {sheet}
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Slot />
      <View accessibilityRole="tablist" style={[st.bar, frost, { paddingBottom: barBottom, backgroundColor: c.bar, borderTopColor: c.line }]}>
        {TABS.slice(0, 2).map((tab) => (
          <TabBtn key={tab.href} {...tab} on={isOn(tab.href)} />
        ))}
        <View style={st.fabSlot}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tnav.quickAdd}
            aria-haspopup="dialog"
            aria-expanded={adding}
            onPress={() => setAdding(true)}
            style={({ pressed }) => [
              st.fab,
              { backgroundColor: pressed ? c.accentPress : c.accent, borderColor: c.bg, boxShadow: c.shadowAccent },
              pressed && { transform: [{ scale: 0.96 }] },
            ]}>
            <Icon name="add" size={30} color={c.onAccent} />
          </Pressable>
        </View>
        {TABS.slice(2).map((tab) => (
          <TabBtn key={tab.href} {...tab} on={isOn(tab.href)} />
        ))}
      </View>
      {sheet}
    </View>
  );
}

function TabBtn({ href, label, icon, iconOn, on }: (typeof TABS)[number] & { on: boolean }) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={on}
      accessibilityState={{ selected: on }}
      onPress={() => router.navigate(href)}
      style={st.tab}>
      {/* The active tab gets a soft accent pill behind its icon. */}
      <View style={[st.indicator, on && { backgroundColor: c.accentSoft }]}>
        <Icon name={on ? iconOn : icon} size={22} color={on ? c.accentText : c.muted} />
      </View>
      <Text numberOfLines={1} style={{ fontFamily: on ? font.textSemi : font.textMedium, fontSize: 11, color: on ? c.ink : c.muted }}>
        {label}
      </Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  sidebar: { width: size.sidebar, borderRightWidth: 1, padding: space.md, gap: 2 },
  side: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, height: 44, borderRadius: radius.md },
  sideAdd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, height: size.tap, borderRadius: radius.md },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderTopWidth: 1,
    paddingTop: 6,
    paddingHorizontal: space.xs,
  },
  tab: { flex: 1, alignItems: 'center', gap: 3, minHeight: 52, justifyContent: 'center' },
  indicator: { width: 56, height: 30, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  fabSlot: { width: 76, alignItems: 'center' },
  // Raised above the bar, ringed with the page colour so it reads as one shape.
  fab: { width: 60, height: 60, marginTop: -22, borderRadius: radius.pill, borderWidth: 4, alignItems: 'center', justifyContent: 'center' },
});
