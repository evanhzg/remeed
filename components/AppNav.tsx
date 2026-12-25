import { router, useGlobalSearchParams, usePathname, useRootNavigationState } from 'expo-router';
import { appVersion } from '@/lib/appVersion';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, type LayoutRectangle, Platform, Pressable, StyleSheet, Text, type DimensionValue, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useConsentQuestion } from '@/components/Consent';
import { GummyIcon, PlusSpin, SlidingPill } from '@/components/Gummy';
import { Logo } from '@/components/Logo';
import { QuickAddFan, QuickAddSheet } from '@/components/QuickAdd';
import { Icon, Mono, TabBarHeight, useIsDesktop, usePalette, type IconName } from '@/components/ui';
import { font, radius, size, space, TINY_BREAKPOINT } from '@/constants/theme';
import { useNarrow } from '@/lib/textScale';
import { NAV_META } from '@/components/navMeta';
import { dismissBoot } from '@/lib/boot';
import { entryHref, keepEntry } from '@/lib/entry';
import { tnav } from '@/lib/i18n';
import { useNavPrefs, useNavPrefsReady, ONBOARDING_VERSION } from '@/lib/navPrefsStore';
import { useSignedIn } from '@/lib/account';
import { useHasDiabetes } from '@/lib/careStore';
import { useSync } from '@/lib/sync';
import { useDrop } from '@/lib/dropStore';
import { devEntry } from '@/lib/devEntry';
import { guestMay, isModalPath, isTabPath, sectionOf, tabOf, type TabPath } from '@/lib/nav';

/** The bar without an account; Suivi joins it with diabetes, for the log kept on the phone. */
const GUEST_TABS = ['stock', 'plan'] as const;
const GUEST_DIABETES_TABS = ['stock', 'plan', 'follow'] as const;

/**
 * The words of the bottom bar grow with the text size only as far as their place allows: a bar has a fifth of the
 * screen for each, and "Aujourd'hui" cut in two reads worse than at its usual size.
 */
const TAB_WORD = Platform.OS === 'web' ? ('min(0.8125rem, max(13px, 3.5vw))' as unknown as number) : 13;

type Tab = { href: TabPath; label: string; icon: IconName; iconOn: IconName };

/** Frosted bar on the web (content scrolls under it); react-native-web passes it through. */
const frost = Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(1.4)', WebkitBackdropFilter: 'blur(18px) saturate(1.4)' } as object) : null;

/** Readable before the set-up: an invitation, the QR code of someone available, and the legal texts (French law: one tap from anywhere). */
// Back from a sign-in page (app/auth.tsx) the tour waits: it goes on where it was once the session is made.
const opensFirst = (path: string) => path.startsWith('/join') || path === '/connect' || path === '/meedling' || path === '/legal' || path === '/auth' || path === devEntry?.path;

/**
 * The app's navigation around every screen: the bottom bar on phones, the
 * sidebar on wide windows. It lives above the root stack, so pushed screens
 * keep it; only true modals go without the bar.
 */
export function AppNav({ children }: { children: ReactNode }) {
  const c = usePalette();
  const desk = useIsDesktop();
  // No room for a word under each icon: the names stay with screen readers.
  const tiny = useNarrow(TINY_BREAKPOINT);
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const pinned = useNavPrefs((p) => p.tabs);
  // Without an account: Plan, Stock and the log. The + stays; sign-in has its own labelled place, last on the bar.
  const guest = !useSignedIn();
  const diabetes = useHasDiabetes();
  const TABS: Tab[] = (guest ? (diabetes ? GUEST_DIABETES_TABS : GUEST_TABS) : pinned).map((id) => ({ href: NAV_META[id].href, label: NAV_META[id].label, icon: NAV_META[id].icon, iconOn: NAV_META[id].iconOn }));
  const bar = TABS.map((x) => x.href);
  // The middle button sits between the two halves of the bar.
  const split = 2;
  // First launch (and any new set-up version): the set-up screen, before anything else.
  const prefsReady = useNavPrefsReady();
  const seen = useNavPrefs((p) => p.seen);
  const navKey = useRootNavigationState()?.key;
  const params = useGlobalSearchParams();
  useEffect(() => {
    if (prefsReady && navKey && seen < ONBOARDING_VERSION && path !== '/welcome' && path !== '/consent' && !opensFirst(path)) {
      // /consent is the tour's own question, over it: neither left nor kept.
      // Where the link pointed: the tour goes there when it ends.
      keepEntry(entryHref(path, params));
      router.replace('/welcome');
    }
  }, [prefsReady, navKey, seen, path]);
  // The loader of public/index.html goes once the first screen is there; the tour lifts it itself.
  useEffect(() => {
    if (prefsReady && navKey && path !== '/welcome' && (seen >= ONBOARDING_VERSION || opensFirst(path))) dismissBoot();
  }, [prefsReady, navKey, seen, path]);
  // Anything else, signed out, goes to Plan; not even drawn on the way.
  const shut = guest && !guestMay(path) && !opensFirst(path);
  // Signed in for the first time after a tour without an account (and the account has no bar yet): the end of the tour.
  const setupDone = useNavPrefs((p) => p.setupDone);
  // In step with the account, or known to stay on the device.
  const synced = useSync((s) => s.status === 'idle' || s.status === 'consent');
  useConsentQuestion(path, !guest && prefsReady && !!navKey && seen >= ONBOARDING_VERSION);
  useEffect(() => {
    if (!guest && synced && !setupDone && prefsReady && navKey && seen >= ONBOARDING_VERSION && path !== '/welcome' && !opensFirst(path)) router.replace('/welcome?part=end');
  }, [guest, synced, setupDone, prefsReady, navKey, seen, path]);
  useEffect(() => {
    if (shut && prefsReady && navKey && seen >= ONBOARDING_VERSION) router.replace('/plan');
  }, [shut, prefsReady, navKey, seen]);
  const bare = path === '/welcome';
  // A page opened from a bubble of Today covers the bar too; the same page opened from elsewhere doesn't.
  const panel = useDrop((d) => d.at?.path === path);
  const covered = panel || isModalPath(path);
  const [adding, setAdding] = useState(false);
  // Screens pin their Save bar above the tab bar.
  const [barHeight, setBarHeight] = useState(0);
  // The tab last visited: screens of no section (settings, circle) keep it lit.
  const last = useRef<TabPath>('/');
  if (isTabPath(path)) last.current = path;
  const section = sectionOf(path, last.current, bar);
  // Settings or the circle keep the last tab lit, but are not that tab: screen readers hear none selected.
  const owner = tabOf(path, bar);
  // The bar clears the iPhone home indicator; on web only CSS knows the inset.
  const barBottom =
    Platform.OS === 'web'
      ? (`max(env(safe-area-inset-bottom), ${space.sm}px)` as DimensionValue)
      : Math.max(insets.bottom, space.sm);
  // Between tabs, navigate. From a pushed screen, close what is above the tab.
  const go = (href: TabPath) => (isTabPath(path) ? router.navigate(href) : router.dismissTo(href));

  // Where each row (sidebar) and each tab (bottom bar) sits, for the sliding pill.
  const [rows, setRows] = useState<Partial<Record<TabPath, LayoutRectangle>>>({});
  const [tabs, setTabs] = useState<Partial<Record<TabPath, LayoutRectangle>>>({});
  const [icon, setIcon] = useState<LayoutRectangle>();
  const [taps, setTaps] = useState<Partial<Record<TabPath, number>>>({});
  const keep = (set: typeof setRows, href: TabPath) => (e: LayoutChangeEvent) => {
    const rect = e.nativeEvent.layout;
    set((all) => ({ ...all, [href]: rect }));
  };
  // Navigate first: the animation never holds it back.
  const press = (href: TabPath) => {
    setAdding(false);
    go(href);
    setTaps((all) => ({ ...all, [href]: (all[href] ?? 0) + 1 }));
  };
  const tab = tabs[section];
  const pill = tab && icon ? { x: tab.x + icon.x, y: tab.y + icon.y, width: icon.width, height: icon.height } : undefined;

  // A keyboard: Alt+Shift+N adds (a reading from the log's tab, else something to stock), Alt+Shift+S goes to
  // the search. With modifiers, so that dictation can't set them off (WCAG 2.1.4); by the key's place (`code`).
  useEffect(() => {
    if (Platform.OS !== 'web' || bare || covered || !isTabPath(path)) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || !e.altKey || !e.shiftKey) return;
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable="true"]') || document.querySelector('[aria-modal="true"]')) return;
      if (e.code === 'KeyN') {
        e.preventDefault();
        router.push(path === '/follow' ? '/log' : '/add');
      } else if (e.code === 'KeyS') {
        const search = [...document.querySelectorAll<HTMLInputElement>('input[inputmode="search"]')].find((i) => i.offsetParent);
        if (!search) return;
        e.preventDefault();
        search.focus();
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [path, bare, covered]);

  // One tree for both layouts, so resizing never remounts the screens.
  return (
    <View style={{ flex: 1, flexDirection: desk ? 'row' : 'column', backgroundColor: c.bg }}>
      {desk && !bare && (
        <View accessibilityRole="tablist" style={[st.sidebar, { borderRightColor: c.line, backgroundColor: c.surface }]}>
          <View style={{ paddingHorizontal: space.md, paddingVertical: space.lg }}>
            <Logo />
          </View>
          <SlidingPill target={rows[section]} style={{ borderRadius: radius.md, backgroundColor: c.accentSoft }} />
          {TABS.map((tab) => {
            const on = tab.href === section;
            const selected = tab.href === owner;
            return (
              <Pressable
                key={tab.href}
                accessibilityRole="tab"
                aria-selected={selected}
                accessibilityState={{ selected }}
                onPress={() => press(tab.href)}
                onLayout={keep(setRows, tab.href)}
                style={({ hovered, pressed }: { hovered?: boolean; pressed: boolean }) => [
                  st.side,
                  { backgroundColor: !on && (hovered || pressed) ? c.bgMuted : 'transparent' },
                ]}>
                <GummyIcon on={on} tap={taps[tab.href] ?? 0}>
                  <Icon name={on ? tab.iconOn : tab.icon} size={20} color={on ? c.accentText : c.ink2} />
                </GummyIcon>
                <Text style={{ fontFamily: on ? font.textSemi : font.text, fontSize: 15, color: on ? c.ink : c.ink2 }}>{tab.label}</Text>
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          {guest ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tnav.signIn}
              onPress={() => router.push('/settings/account')}
              style={({ pressed }) => [st.sideAdd, { marginBottom: space.sm, borderWidth: 1, borderColor: c.lineDefault, backgroundColor: pressed ? c.accentSoft : 'transparent' }]}>
              <Icon name="log-in-outline" size={20} color={c.accentText} />
              <Text style={{ fontFamily: font.textMedium, color: c.accentText, fontSize: 15 }}>{tnav.signIn}</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tnav.quickAdd}
            aria-haspopup="dialog"
            onPress={() => setAdding(true)}
            style={({ pressed }) => [st.sideAdd, { backgroundColor: pressed ? c.accentPress : c.accent, boxShadow: c.shadowAccent }]}>
            <Icon name="add" size={20} color={c.onAccent} />
            <Text style={{ fontFamily: font.textMedium, color: c.onAccent, fontSize: 15 }}>{tnav.quickTitle}</Text>
          </Pressable>
          <Mono style={{ fontSize: 13, color: c.muted, padding: space.md }}>{`remeed ${appVersion()}`}</Mono>
        </View>
      )}
      <TabBarHeight.Provider value={!desk && !covered ? barHeight : 0}>
        <View style={{ flex: 1 }}>{shut ? null : children}</View>
      </TabBarHeight.Provider>
      {desk ? <QuickAddSheet open={adding} onClose={() => setAdding(false)} /> : <QuickAddFan open={adding && !covered} onClose={() => setAdding(false)} bottom={barHeight} />}
      {!desk && !covered && (
      <View accessibilityRole="tablist" onLayout={(e) => setBarHeight(Math.round(e.nativeEvent.layout.height))} style={[st.bar, frost, { paddingBottom: barBottom, backgroundColor: c.bar, borderTopColor: c.line }]}>
        <SlidingPill target={pill} style={{ borderRadius: radius.pill, backgroundColor: c.accentSoft }} />
        {TABS.slice(0, split).map((tab) => (
          <TabBtn key={tab.href} {...tab} tiny={tiny} on={tab.href === section} selected={tab.href === owner} tap={taps[tab.href] ?? 0} onPress={() => press(tab.href)} onLayout={keep(setTabs, tab.href)} onIconLayout={setIcon} />
        ))}
        <View style={[st.fabSlot, tiny && { width: 60 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tnav.quickAdd}
            aria-haspopup="dialog"
            aria-expanded={adding}
            onPress={() => setAdding(!adding)}
            style={({ pressed }) => [
              st.fab,
              { backgroundColor: c.bg, boxShadow: c.shadowAccent },
              pressed && { transform: [{ scale: 0.96 }] },
            ]}>
            {({ pressed }) => (
              <View style={[st.fabDisc, { backgroundColor: pressed ? c.accentPress : c.accent }]}>
                <PlusSpin open={adding}>
                  <Icon name="add" size={30} color={c.onAccent} />
                </PlusSpin>
              </View>
            )}
          </Pressable>
        </View>
        {TABS.slice(split).map((tab) => (
          <TabBtn key={tab.href} {...tab} tiny={tiny} on={tab.href === section} selected={tab.href === owner} tap={taps[tab.href] ?? 0} onPress={() => press(tab.href)} onLayout={keep(setTabs, tab.href)} onIconLayout={setIcon} />
        ))}
        {guest ? (
          <>
            {/* Without the log, its place stays empty: the + keeps the middle. */}
            {TABS.length < 3 ? <View style={st.tab} /> : null}
            <Pressable accessibilityRole="button" accessibilityLabel={tnav.signIn} testID="nav-sign-in" onPress={() => router.push('/settings/account')} style={st.tab}>
              <View style={st.indicator}>
                <Icon name="log-in-outline" size={22} color={c.accentText} />
              </View>
              {tiny ? null : (
                <Text style={{ fontFamily: font.textMedium, fontSize: TAB_WORD, textAlign: 'center', color: c.accentText }}>{tnav.signIn}</Text>
              )}
            </Pressable>
          </>
        ) : null}
      </View>
      )}
    </View>
  );
}

type TabBtnProps = Tab & {
  on: boolean;
  /** Said as selected: false on a screen that only keeps the tab lit. */
  selected: boolean;
  tiny: boolean;
  tap: number;
  onPress: () => void;
  onLayout: (e: LayoutChangeEvent) => void;
  onIconLayout: (rect: LayoutRectangle) => void;
};

function TabBtn({ label, icon, iconOn, on, selected, tiny, tap, onPress, onLayout, onIconLayout }: TabBtnProps) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={label}
      aria-selected={selected}
      accessibilityState={{ selected }}
      onPress={onPress}
      onLayout={onLayout}
      style={st.tab}>
      {/* The sliding pill sits behind the active tab's icon. */}
      <View style={st.indicator} onLayout={(e) => onIconLayout(e.nativeEvent.layout)}>
        <GummyIcon on={on} tap={tap}>
          <Icon name={on ? iconOn : icon} size={22} color={on ? c.accentText : c.muted} />
        </GummyIcon>
      </View>
      {tiny ? null : <Text style={{ fontFamily: on ? font.textSemi : font.textMedium, fontSize: TAB_WORD, textAlign: 'center', color: on ? c.ink : c.muted }}>{label}</Text>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  sidebar: { width: size.sidebar, borderRightWidth: 1, padding: space.md, gap: 2 },
  side: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, minHeight: 44, borderRadius: radius.md },
  sideAdd: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, minHeight: size.tap, borderRadius: radius.md },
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
  // Raised above the bar, ringed with the page colour so it reads as one shape. The ring is the button's own
  // background and the disc a view of its own: as a border, iOS left a blue square over it once the + had turned.
  fab: { width: 60, height: 60, marginTop: -22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  fabDisc: { width: 52, height: 52, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
});
