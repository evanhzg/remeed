import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_400Regular, JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { Outfit_700Bold, Outfit_800ExtraBold } from '@expo-google-fonts/outfit';
import Ionicons from '@expo/vector-icons/Ionicons';
import { loadAsync, unloadAsync, useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { AppNav } from '@/components/AppNav';
import { ConsumeHost } from '@/components/ConsumeHost';
import { MeedsPop } from '@/components/MeedsPop';
import { AlarmBanner, TimerWatcher } from '@/components/GoalsTimer';
import { GuestNotesQuestion } from '@/components/GuestNotes';
import { PersonSync } from '@/components/PersonColors';
import { TurnUpright } from '@/components/TurnUpright';
import { useColorScheme } from '@/components/useColorScheme';
import { usePalette } from '@/components/ui';
import { startDayTally } from '@/lib/daysStore';
import { enterOpensLinks } from '@/lib/enterLinks';
import { retryFailedFont } from '@/lib/iconRetry';
import { useDrop } from '@/lib/dropStore';
import { startOutbox } from '@/lib/outboxStore';
import { keepPushZone } from '@/lib/push';
import { startSync } from '@/lib/sync';

export { ErrorBoundary } from 'expo-router';

SplashScreen.preventAutoHideAsync();

/** The longest the first screen waits for the fonts before showing in the phone's own. */
const FONT_WAIT_MS = 3000;

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  enterOpensLinks(document);
  retryFailedFont(window, () => document.fonts.load('16px ionicons'), async () => {
    await unloadAsync('ionicons');
    await loadAsync(Ionicons.font);
  });
}

// Background sync with the account, when signed in (Réglages), and today's dose count for the weekly review.
if (typeof window !== 'undefined') {
  startSync();
  startOutbox();
  startDayTally();
  // Back from a trip, or just landed: reminders follow the phone's time zone.
  const zone = () => void keepPushZone().catch(() => undefined);
  setTimeout(zone, 3000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && zone());
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    // With the rest, so an icon drawn before its file is there fills in when it arrives.
    ...Ionicons.font,
    Outfit_700Bold,
    Outfit_800ExtraBold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
  });

  // A slow or failed font download never stops the app: it opens in the system
  // font, and the browser swaps ours in when they land.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), FONT_WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  const ready = loaded || !!error || waited;
  useEffect(() => {
    if (ready) SplashScreen.hideAsync();
  }, [ready]);

  const scheme = useColorScheme();
  const p = usePalette();
  // The status bar (iOS, Android) takes the page's colour, whatever the look: no white band above it.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
      m.content = p.bg;
    });
    // The installed iPhone app paints its status bar with the page's own background, not theme-color.
    document.documentElement.style.backgroundColor = p.bg;
    document.body.style.backgroundColor = p.bg;
  }, [p.bg]);
  // The page that opens from a bubble of Today lets it show while it moves; still, it is a page like the others.
  const moving = useDrop((s) => (s.phase !== 'open' ? s.at?.route : undefined));
  if (!ready) return null;
  const panel = (name: string, presentation?: 'modal') =>
    name === moving ? { presentation: 'transparentModal' as const, contentStyle: { backgroundColor: 'transparent' } } : { ...(presentation ? { presentation } : {}), contentStyle: { backgroundColor: p.bg } };
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  return (
    <ThemeProvider value={{ ...base, colors: { ...base.colors, background: p.bg, card: p.bg, primary: p.accent, text: p.ink, border: p.line } }}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <AppNav>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: p.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add" options={{ presentation: 'modal' }} />
          <Stack.Screen name="log" options={{ presentation: 'modal' }} />
          <Stack.Screen name="check" options={{ presentation: 'modal' }} />
          <Stack.Screen name="reminder" options={{ presentation: 'modal' }} />
          <Stack.Screen name="due" options={{ presentation: 'modal' }} />
          <Stack.Screen name="emergency" options={{ presentation: 'modal' }} />
          <Stack.Screen name="sources" options={{ presentation: 'modal' }} />
          <Stack.Screen name="sick" options={panel('sick', 'modal')} />
          <Stack.Screen name="travel" options={panel('travel', 'modal')} />
          <Stack.Screen name="costs" options={{ presentation: 'modal' }} />
          <Stack.Screen name="visit" options={panel('visit', 'modal')} />
          <Stack.Screen name="prescription" options={{ presentation: 'modal' }} />
          <Stack.Screen name="consent" options={{ presentation: 'modal' }} />
          {['week', 'wrapped', 'allwell', 'evening', 'pouches', 'pouch/[id]'].map((name) => (
            <Stack.Screen key={name} name={name} options={panel(name)} />
          ))}
          <Stack.Screen name="design" />
          <Stack.Screen name="item/[id]" />
          <Stack.Screen name="meals" />
        </Stack>
      </AppNav>
      <ConsumeHost />
      <GuestNotesQuestion />
      <MeedsPop />
      <PersonSync />
      <TimerWatcher />
      <AlarmBanner />
      <TurnUpright />
    </ThemeProvider>
  );
}
