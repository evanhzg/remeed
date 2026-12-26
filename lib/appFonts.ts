import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { JetBrainsMono_400Regular, JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono';
import { Outfit_700Bold, Outfit_800ExtraBold } from '@expo-google-fonts/outfit';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { FontSource } from 'expo-font';

/** The fonts of the phone apps: the packages' own files. The web has lighter ones (appFonts.web.ts). */
export const APP_FONTS: Record<string, FontSource> = {
  ...Ionicons.font,
  Outfit_700Bold,
  Outfit_800ExtraBold,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
};

/** The longest the first screen waits for the fonts before showing in the phone's own. */
export const FONT_WAIT_MS = 3000;
