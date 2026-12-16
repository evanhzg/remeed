import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Slot, usePathname } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, type DimensionValue, View } from 'react-native';
import { Logo } from '@/components/Logo';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Mono, useIsDesktop, usePalette, type IconName } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { t } from '@/lib/i18n';

const TABS: { href: '/' | '/stock' | '/plan' | '/follow'; label: string; icon: IconName; iconOn: IconName }[] = [
  { href: '/', label: t.today, icon: 'sunny-outline', iconOn: 'sunny' },
  { href: '/stock', label: t.stock, icon: 'cube-outline', iconOn: 'cube' },
  { href: '/plan', label: t.plan, icon: 'notifications-outline', iconOn: 'notifications' },
  { href: '/follow', label: t.follow, icon: 'pulse-outline', iconOn: 'pulse' },
];

export default function TabsLayout() {
  const c = usePalette();
  const desk = useIsDesktop();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  // The bar clears the iPhone home indicator; on web only CSS knows the inset.
  const barBottom =
    Platform.OS === 'web'
      ? (`max(env(safe-area-inset-bottom), ${space.sm}px)` as DimensionValue)
      : Math.max(insets.bottom, space.sm);
  const isOn = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  if (desk) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
        <View style={[st.sidebar, { borderRightColor: c.line, backgroundColor: c.bg }]}>
          <View style={{ paddingHorizontal: space.md, paddingVertical: space.lg }}>
            <Logo />
          </View>
          {TABS.map((tab) => {
            const on = isOn(tab.href);
            return (
              <Pressable
                key={tab.href}
                accessibilityRole="link"
                onPress={() => router.navigate(tab.href)}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  st.side,
                  { backgroundColor: on ? c.bgMuted : hovered || pressed ? c.bgSubtle : 'transparent' },
                ]}>
                <Ionicons name={on ? tab.iconOn : tab.icon} size={20} color={on ? c.accent : c.ink2} />
                <Text style={{ fontFamily: on ? font.textSemi : font.text, fontSize: 15, color: on ? c.ink : c.ink2 }}>{tab.label}</Text>
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => router.push('/log')}
            style={({ pressed }) => [st.sideAdd, { backgroundColor: pressed ? c.accentPress : c.accent }]}>
            <Ionicons name="add" size={20} color={c.onAccent} />
            <Text style={{ fontFamily: font.textMedium, color: c.onAccent, fontSize: 15 }}>{t.logAction}</Text>
          </Pressable>
          <Mono style={{ fontSize: 11, color: c.muted, padding: space.md }}>v0.1 · local</Mono>
        </View>
        <View style={{ flex: 1 }}>
          <Slot />
        </View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Slot />
      <View style={[st.bar, { paddingBottom: barBottom, backgroundColor: c.bg, borderTopColor: c.line }]}>
        {TABS.slice(0, 2).map((tab) => (
          <TabBtn key={tab.href} {...tab} on={isOn(tab.href)} />
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.logAction}
          onPress={() => router.push('/log')}
          style={({ pressed }) => [st.fab, { backgroundColor: pressed ? c.accentPress : c.accent }]}>
          <Ionicons name="add" size={30} color={c.onAccent} />
        </Pressable>
        {TABS.slice(2).map((tab) => (
          <TabBtn key={tab.href} {...tab} on={isOn(tab.href)} />
        ))}
      </View>
    </View>
  );
}

function TabBtn({ href, label, icon, iconOn, on }: (typeof TABS)[number] & { on: boolean }) {
  const c = usePalette();
  return (
    <Pressable accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => router.navigate(href)} style={st.tab}>
      <Ionicons name={on ? iconOn : icon} size={24} color={on ? c.accent : c.muted} />
      <Text style={{ fontFamily: on ? font.textSemi : font.text, fontSize: 11, color: on ? c.ink : c.muted }}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  sidebar: { width: size.sidebar, borderRightWidth: 1, padding: space.md, gap: 2 },
  side: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, height: 42, borderRadius: radius.md },
  sideAdd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, height: size.tap, borderRadius: radius.md },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingTop: space.sm,
  },
  tab: { flex: 1, alignItems: 'center', gap: 2, minHeight: size.tap, justifyContent: 'center' },
  fab: { width: 56, height: 56, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', marginHorizontal: space.sm },
});
