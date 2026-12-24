import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Body, Button, Row, useIsDesktop, usePalette } from '@/components/ui';
import { radius, space } from '@/constants/theme';

const SHOW_MS = 10_000;

/** One message with one "undo", above the tab bar, gone after a few seconds. */
export function UndoToast({ text, action, onUndo, onDone, extra, icon = 'arrow-undo', ms = SHOW_MS }: { text: string; action: string; onUndo: () => void; onDone: () => void; extra?: { label: string; onPress: () => void }; icon?: 'arrow-undo' | 'chevron-forward'; ms?: number }) {
  const c = usePalette();
  const desk = useIsDesktop();
  const insets = useSafeAreaInsets();
  useEffect(() => {
    const timer = setTimeout(onDone, ms);
    return () => clearTimeout(timer);
  }, [text, onDone, ms]);
  const base = desk ? space.xxl : 104;
  const bottom = Platform.OS === 'web' ? (`calc(${base}px + env(safe-area-inset-bottom))` as unknown as number) : base + insets.bottom;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: space.lg, right: space.lg, bottom, alignItems: 'center' }}>
      <Row
        role="status"
        aria-live="polite"
        testID="undo-toast"
        style={{ width: '100%', maxWidth: 480, flexWrap: 'wrap', padding: space.sm, paddingLeft: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, backgroundColor: c.surface, boxShadow: c.shadowRaised }}>
        <Body style={{ flex: 1 }}>{text}</Body>
        {extra ? (
          <Button
            compact
            variant="ghost"
            label={extra.label}
            onPress={() => {
              extra.onPress();
              onDone();
            }}
          />
        ) : null}
        <Button
          compact
          variant="soft"
          icon={icon}
          label={action}
          onPress={() => {
            onUndo();
            onDone();
          }}
        />
      </Row>
    </View>
  );
}
