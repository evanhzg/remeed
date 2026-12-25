import { AccessibilityInfo, Platform } from 'react-native';

/** Read out by VoiceOver and TalkBack. On the web the live region does it (components/ToastHost.tsx): iOS has none. */
export function announce(text: string) {
  if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
}

// The web's live region for what the toast doesn't say. It is there before its first words: one that
// arrives with its text is not read.
const region = (() => {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || !document.body) return null;
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.id = 'said';
  el.style.cssText = 'position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  document.body.appendChild(el);
  return el;
})();

/** Said by the screen reader, on the web and on a phone. */
export function say(text: string) {
  if (region) region.textContent = text;
  else announce(text);
}
