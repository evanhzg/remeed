// The one piece of react-dom the app uses (components/FloatMenu.tsx); react-native-web brings react-dom itself.
declare module 'react-dom' {
  import type { ReactNode, ReactPortal } from 'react';
  export function createPortal(children: ReactNode, container: Element): ReactPortal;
}
