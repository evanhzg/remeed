import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Button, Card, Eyebrow, Field, Muted, Row } from '@/components/ui';
import { WidgetChoices } from '@/components/WidgetChoices';
import { SignInFirst } from '@/components/SignInFirst';
import { space } from '@/constants/theme';
import { t, twidget, twidgetSizes } from '@/lib/i18n';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';
import { listWidgets, newWidget, registerWidget, revokeWidgets, type WidgetInfo } from '@/lib/widget';

/** Scripts made before this don't follow the choices below: they need one last copy. */
const FOLLOWS_SINCE = '2026-12-17T17:20';
const SCRIPTABLE = 'https://apps.apple.com/app/scriptable/id1405459188';

/** Réglages: make a Scriptable widget for the iPhone home screen, and revoke them. */
export function WidgetCard() {
  return (
    <>
      <WidgetScript />
      <WidgetChoices />
    </>
  );
}

function WidgetScript() {
  const online = useOnline();
  const signedIn = online !== 'off';
  const [list, setList] = useState<WidgetInfo[]>([]);
  const [script, setScript] = useState('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    listWidgets().then(setList, () => setList([]));
  }, []);
  useEffect(() => {
    if (signedIn) refresh();
  }, [signedIn, refresh]);

  const create = () => {
    setNote('');
    const w = newWidget();
    setScript(w.script);
    // Copy inside the tap (iOS refuses the clipboard after an await), save right after.
    navigator.clipboard?.writeText(w.script).then(
      () => setCopied(true),
      () => setCopied(false),
    ) ?? setCopied(false);
    setBusy(true);
    registerWidget(w.token)
      .then(refresh, () => {
        setScript('');
        setCopied(null);
        setNote(twidget.error);
      })
      .finally(() => setBusy(false));
  };

  const revoke = async () => {
    if (!window.confirm(twidget.revokeConfirm)) return;
    setBusy(true);
    try {
      await revokeWidgets();
      setScript('');
      setCopied(null);
      refresh();
    } catch {
      setNote(twidget.error);
    } finally {
      setBusy(false);
    }
  };

  const last = list.map((w) => w.last_used_at).filter(Boolean).sort().pop();
  const minutes = last ? Math.max(0, Math.floor((Date.now() - Date.parse(last)) / 60_000)) : null;

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{twidget.title}</Eyebrow>
      <Muted>{twidget.intro}</Muted>
      {!signedIn ? (
        <SignInFirst text={twidget.signInFirst} />
      ) : online === 'local' ? (
        <ConsentFirst text={tco.needWidget} />
      ) : (
        <>
          {list.length ? <Muted>{`${twidget.active(list.length)}${minutes !== null ? ` · ${twidget.lastUsed(t.ago(minutes))}` : ''}`}</Muted> : null}
          {list.length && !script && list.every((w) => w.created_at < FOLLOWS_SINCE) ? <Muted style={{ fontSize: 13 }}>{twidgetSizes.replace}</Muted> : null}
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            <Button icon="apps-outline" label={twidget.create} disabled={busy} onPress={create} />
            <Button variant="ghost" icon="open-outline" label={twidget.openStore} onPress={() => Linking.openURL(SCRIPTABLE)} />
          </Row>
          {script ? (
            <>
              <Muted>{copied ? twidget.copied : twidget.notCopied}</Muted>
              {twidgetSizes.steps.map((s) => (
                <Muted key={s}>{s}</Muted>
              ))}
              <Muted style={{ fontSize: 13 }}>{twidgetSizes.several}</Muted>
              <Muted style={{ fontSize: 13 }}>{twidget.tap}</Muted>
              {copied === false ? <Field label={twidget.script} value={script} editable={false} multiline selectTextOnFocus style={{ height: 120, fontSize: 12 }} /> : null}
              <Muted style={{ fontSize: 13 }}>{twidget.private}</Muted>
            </>
          ) : null}
          {list.length ? (
            <Row>
              <Button variant="soft" icon="trash-outline" label={twidget.revoke} disabled={busy} onPress={revoke} />
            </Row>
          ) : null}
        </>
      )}
      {note ? <Muted>{note}</Muted> : null}
    </Card>
  );
}
