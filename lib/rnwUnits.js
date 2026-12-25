// Stands in for react-native-web's normalizeValueWithProperty (metro.config.js), which writes every number of a
// style in px. Font sizes and line heights are written in rem instead, so that text follows the size chosen in
// the browser and in Réglages (lib/textScale.ts). Everything else is left to the original.
import normalize from 'react-native-web/dist/exports/StyleSheet/compiler/normalizeValueWithProperty';

export default function normalizeValueWithProperty(value, property) {
  if ((property === 'fontSize' || property === 'lineHeight') && typeof value === 'number') return `${value / 16}rem`;
  return normalize(value, property);
}
