import { AccessibilityInfo, Platform } from 'react-native';

/** Read out by VoiceOver and TalkBack. On the web the live region does it (components/ToastHost.tsx): iOS has none. */
export function announce(text: string) {
  if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(text);
}
