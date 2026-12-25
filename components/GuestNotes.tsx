import { useState } from 'react';
import { Modal, View } from 'react-native';
import { Body, Button, Card, H2, Muted, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { tsync } from '@/lib/i18n';
import { useGuestQuestion } from '@/lib/guestNotesStore';
import { answerGuestNotes, useSync } from '@/lib/sync';
import { accountName } from '@/lib/tutorText';

/** Signing in on a phone that holds notes made without an account: they go there only on a yes. */
export function GuestNotesQuestion() {
  const c = usePalette();
  const ask = useGuestQuestion((s) => s.ask);
  const email = useSync((s) => s.email);
  const [busy, setBusy] = useState(false);
  if (!ask) return null;
  const answer = (add: boolean) => {
    setBusy(true);
    void answerGuestNotes(add).finally(() => setBusy(false));
  };
  return (
    // Back does not answer: it is asked until one of the two is chosen.
    <Modal visible transparent animationType="fade" onRequestClose={() => undefined} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'center', padding: space.lg, backgroundColor: c.scrim }}>
        <Card role="dialog" aria-modal testID="guest-notes" style={{ gap: space.md, width: '100%', maxWidth: 440, alignSelf: 'center', backgroundColor: c.surface }}>
          <H2 accessibilityRole="header">{tsync.guestTitle}</H2>
          <Body>{tsync.guestBody(accountName(email ?? ''))}</Body>
          {/* The same button twice: neither answer is pushed. */}
          <Button variant="outline" label={tsync.guestAdd} disabled={busy} onPress={() => answer(true)} />
          <Button variant="outline" label={tsync.guestLeave} disabled={busy} onPress={() => answer(false)} />
          <Muted style={{ fontSize: 13 }}>{tsync.guestHint}</Muted>
        </Card>
      </View>
    </Modal>
  );
}
