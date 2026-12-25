import { router } from 'expo-router';
import { useState } from 'react';
import { Button, Card, Field, Muted, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { tcircle } from '@/lib/i18n';
import { pastedInvite } from '@/lib/pastedInvite';

/** Invited, but the app was opened without the link: a place to paste it. */
export function PasteInvite() {
  const c = usePalette();
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  const go = () => {
    const code = pastedInvite(text);
    if (!code) return setBad(true);
    router.replace(`/join?code=${code}`);
  };
  return (
    <Card style={{ gap: space.md }}>
      <Muted>{tcircle.pasteHint}</Muted>
      <Field label={tcircle.pasteLabel} value={text} onChangeText={(t) => { setText(t); setBad(false); }} autoCapitalize="none" autoCorrect={false} onSubmitEditing={go} />
      <Button icon="arrow-forward" label={tcircle.pasteGo} onPress={go} />
      {bad ? <Muted testID="paste-bad" style={{ color: c.danger }}>{tcircle.pasteBad}</Muted> : null}
    </Card>
  );
}
