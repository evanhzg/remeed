#!/bin/sh
# Rebuilds assets/fonts/*.woff2, the web's copies of the fonts (lib/appFonts.web.ts), from the
# Google Fonts and Ionicons packages. Run it after updating one of them.
# Needs fonttools and brotli (pip install fonttools brotli); not a dependency of the app.
set -eu
cd "$(dirname "$0")/.."
# Latin (with Latin Extended-A), punctuation, currency, arrows, maths and shapes. Any other
# letter someone types is drawn in the phone's own font.
RANGES="U+0000-017F,U+0192,U+0218-021B,U+02B0-02FF,U+0300-036F,U+03BC,U+2700-27BF,U+2000-209F,U+20A0-20CF,U+2100-214F,U+2150-22FF,U+25A0-25FF,U+FFFD"
g=node_modules/@expo-google-fonts
for f in inter/400Regular/Inter_400Regular inter/500Medium/Inter_500Medium inter/600SemiBold/Inter_600SemiBold \
  jetbrains-mono/400Regular/JetBrainsMono_400Regular jetbrains-mono/500Medium/JetBrainsMono_500Medium \
  outfit/700Bold/Outfit_700Bold outfit/800ExtraBold/Outfit_800ExtraBold; do
  pyftsubset "$g/$f.ttf" --unicodes="$RANGES" --layout-features+=tnum --flavor=woff2 --output-file="assets/fonts/${f##*/}.woff2"
done
# Every icon, only compressed: which ones are drawn depends on what people choose.
pyftsubset node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf \
  --unicodes='*' --layout-features='*' --glyph-names --flavor=woff2 --output-file=assets/fonts/Ionicons.woff2
