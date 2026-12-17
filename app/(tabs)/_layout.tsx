import { Slot } from 'expo-router';

// The tab bar and sidebar live in components/AppNav (root layout), so pushed screens keep them.
export default function TabsLayout() {
  return <Slot />;
}
