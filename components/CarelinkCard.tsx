import { useState } from 'react';
import { Body, Button, Card, Eyebrow, Field, Mono, Muted, Row, usePalette } from '@/components/ui';
import { clock, useNow } from '@/components/diabetes';
import { space } from '@/constants/theme';
import { carelinkDisconnect, carelinkFinish, carelinkLoginUrl } from '@/lib/carelink';
import { warmup } from '@/lib/cgm';
import { useCgm } from '@/lib/cgmStore';
import { num, t, tcl } from '@/lib/i18n';
import { useSync } from '@/lib/sync';

const minutesSince = (iso: string | undefined, now: number) => (iso ? Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000)) : undefined);

/** Pump and sensor facts from the last CareLink read, as label/value pairs. */
export function usePumpFacts(): [string, string][] {
  const s = useCgm((x) => x.status);
  if (!s || s.status !== 'connected') return [];
  const out: [string, string][] = [];
  if (s.pumpSuspended) out.push([tcl.suspended, '⏸']);
  if (s.reservoirUnits !== undefined) out.push([tcl.reservoir, `${num(Math.round(s.reservoirUnits))} U`]);
  if (s.pumpBatteryPercent !== undefined) out.push([tcl.battery, `${s.pumpBatteryPercent} %`]);
  if (s.sensorHoursLeft !== undefined) out.push([tcl.sensor, tcl.sensorLeft(Math.round(s.sensorHoursLeft))]);
  if (s.activeInsulin !== undefined) out.push([tcl.iob, `${num(Math.round(s.activeInsulin * 10) / 10)} U`]);
  return out;
}

/** "Capteur en mise en route", with the times, while a new sensor has no reading yet. */
export function useWarmup(): string | null {
  const status = useCgm((x) => x.status);
  const readings = useCgm((x) => x.readings);
  const now = useNow().getTime();
  const w = status?.status === 'connected' ? warmup(status.warmupSince, readings, now) : null;
  return w && tcl.warmupSince(clock(w.since), w.until && clock(w.until));
}

/** Réglages: connect the account to CareLink, and see what it last read. */
export function CarelinkCard() {
  const c = usePalette();
  const signedIn = useSync((s) => s.status !== 'off');
  const status = useCgm((s) => s.status);
  const now = useNow().getTime();
  const facts = usePumpFacts();
  const warming = useWarmup();
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [opened, setOpened] = useState(false);

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch {
      setNote(tcl.error);
    } finally {
      setBusy(false);
    }
  };

  const open = run(async () => {
    // Open the tab first: a window opened after an await is blocked as a pop-up.
    const tab = window.open('about:blank', '_blank');
    const url = await carelinkLoginUrl();
    if (tab) tab.location.href = url;
    else window.location.href = url;
    setOpened(true);
  });

  const finish = run(async () => {
    const r = await carelinkFinish(code);
    if (r.error) setNote(tcl.errors[r.error] ?? tcl.error);
    else {
      setCode('');
      setOpened(false);
      setNote(r.warning ? `${tcl.waiting} (${r.warning})` : tcl.waiting);
    }
  });

  const connected = status?.status === 'connected';
  const since = minutesSince(status?.lastReading, now);

  let body;
  if (!signedIn) body = <Muted>{tcl.signInFirst}</Muted>;
  else if (connected)
    body = (
      <>
        <Body style={{ color: c.success }}>{tcl.connected}</Body>
        {status?.pumpInRange === false ? <Body style={{ color: c.warn }}>{tcl.outOfRange}</Body> : null}
        {warming ? (
          <Body>{`${tcl.warmup}. ${warming}`}</Body>
        ) : since === undefined ? (
          <Muted>{tcl.waiting}</Muted>
        ) : since > 20 ? (
          <Body style={{ color: c.warn }}>{tcl.noReading(since)}</Body>
        ) : (
          <Muted>{`${tcl.lastReading(t.ago(since))}${status?.lastValue ? ` · ${status.lastValue} mg/dL` : ''}`}</Muted>
        )}
        {facts.map(([k, v]) => (
          <Row key={k} style={{ justifyContent: 'space-between' }}>
            <Muted>{k}</Muted>
            <Mono>{v}</Mono>
          </Row>
        ))}
        <Row>
          <Button
            variant="soft"
            icon="unlink-outline"
            label={tcl.disconnect}
            disabled={busy}
            onPress={run(async () => {
              if (window.confirm(tcl.disconnectConfirm)) await carelinkDisconnect();
            })}
          />
        </Row>
      </>
    );
  else
    body = (
      <>
        {status?.status === 'error' ? <Body style={{ color: c.warn }}>{tcl.reconnect}</Body> : null}
        <Muted>{tcl.computer}</Muted>
        <Muted>{tcl.step1}</Muted>
        <Muted>{tcl.step2}</Muted>
        <Muted>{tcl.step3}</Muted>
        <Muted>{tcl.step4}</Muted>
        <Row>
          <Button icon="open-outline" label={tcl.open} disabled={busy} onPress={open} />
        </Row>
        <Field label={tcl.paste} value={code} onChangeText={setCode} autoCapitalize="none" autoCorrect={false} placeholder="com.medtronic.carepartner:/sso?code=…" />
        <Row>
          <Button icon="link-outline" label={tcl.connect} disabled={busy || !code.trim() || (!opened && !code.includes('code='))} onPress={finish} />
        </Row>
      </>
    );

  return (
    <Card style={{ gap: space.md }}>
      <Eyebrow>{tcl.title}</Eyebrow>
      <Muted>{tcl.intro}</Muted>
      {body}
      {note ? <Muted>{note}</Muted> : null}
      <Muted style={{ fontSize: 13 }}>{tcl.unofficial}</Muted>
    </Card>
  );
}
