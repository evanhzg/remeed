import { FontDisplay, type FontSource } from 'expo-font';

// The web's fonts, made small for a slow network (scripts/subset-fonts.sh): WOFF2, Latin letters
// only. The names are the ones the styles and @expo/vector-icons ask for.
// Text is drawn in the system font until ours lands, never left blank. Icons stay blank meanwhile.
const text = (uri: number): FontSource => ({ uri, display: FontDisplay.SWAP });

export const APP_FONTS: Record<string, FontSource> = {
  ionicons: require('../assets/fonts/Ionicons.woff2'),
  Outfit_700Bold: text(require('../assets/fonts/Outfit_700Bold.woff2')),
  Outfit_800ExtraBold: text(require('../assets/fonts/Outfit_800ExtraBold.woff2')),
  Inter_400Regular: text(require('../assets/fonts/Inter_400Regular.woff2')),
  Inter_500Medium: text(require('../assets/fonts/Inter_500Medium.woff2')),
  Inter_600SemiBold: text(require('../assets/fonts/Inter_600SemiBold.woff2')),
  JetBrainsMono_400Regular: text(require('../assets/fonts/JetBrainsMono_400Regular.woff2')),
  JetBrainsMono_500Medium: text(require('../assets/fonts/JetBrainsMono_500Medium.woff2')),
};

/** The page is usable in the system font: ours swap in when they land. Cached, they are there well before this. */
export const FONT_WAIT_MS = 800;
