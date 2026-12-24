import { useState } from 'react';
import { View } from 'react-native';
import { CarelinkBody } from '@/components/CarelinkCard';
import { Chip, useNow } from '@/components/diabetes';
import { Body, Button, Card, Eyebrow, Field, Mono, Muted, Row, usePalette } from '@/components/ui';
import { SignInFirst } from '@/components/SignInFirst';
import { space } from '@/constants/theme';
import { useCgm } from '@/lib/cgmStore';
import { formatGlucose } from '@/lib/diabetes';
import { useDiabetes } from '@/lib/diabetesStore';
import { num, t, tsen } from '@/lib/i18n';
import { sensorConnect, sensorDisconnect } from '@/lib/sensor';
import type { DexcomRegion, Followed, Provider } from '@/lib/sensorParse';
import { ConsentFirst } from '@/components/Consent';
import { tco } from '@/lib/consentText';
import { useOnline } from '@/lib/sync';
import { ask } from '@/lib/device';

type Source = 'carelink' | Provider;
const SOURCES: Source[] = ['carelink', 'dexcom', 'libre'];
const REGIONS: DexcomRegion[] = ['ous', 'us', 'jp'];

/** Réglages: where the sensor readings come from. One account at a time; once connected, only that one shows. */
export function SensorCard() {
  const online = useOnline();
  const signedIn = online !== 'off';
  const status = useCgm((s) => s.status);
  const last: Source | null = status ? (status.provider ?? 'carelink') : null;
  const linked = status?.status === 'connected' ? last : null;
  const [picked, setPicked] = useState<Source | null>(null);
  const source = linked ?? picked ?? last;
  return (
    <Card testID="sensor-card" style={{ gap: space.md }}>
      <Eyebrow>{tsen.title}</Eyebrow>
      {!linked && <Muted>{tsen.intro}</Muted>}
      {!signedIn ? (
        <SignInFirst text={tsen.signInFirst} />
      ) : online === 'local' ? (
        <ConsentFirst text={tco.needSensor} />
      ) : (
        <>
          {linked ? (
            <Body style={{ fontSize: 18 }}>{tsen.names[linked]}</Body>
          ) : (
            <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
              {SOURCES.map((s) => (
                <Chip key={s} label={tsen.names[s]} on={s === source} onPress={() => setPicked(s)} />
              ))}
            </Row>
          )}
          {source === 'carelink' ? <CarelinkBody /> : source ? <Account key={source} provider={source} /> : null}
        </>
      )}
    </Card>
  );
}

/** Dexcom or FreeStyle: the sign-in form, or what was last read. */
function Account({ provider }: { provider: Provider }) {
  const c = usePalette();
  const status = useCgm((s) => s.status);
  const unit = useDiabetes((s) => s.settings.unit);
  const now = useNow().getTime();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [region, setRegion] = useState<DexcomRegion>('ous');
  const [people, setPeople] = useState<Followed[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const x = tsen[provider];
  const connected = status?.status === 'connected';

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote('');
    try {
      await fn();
    } catch {
      setNote(tsen.errors.server);
    } finally {
      setBusy(false);
    }
  };
  const connect = (person?: string) =>
    run(async () => {
      const r = await sensorConnect({ provider, username: username.trim(), password, person, ...(provider === 'dexcom' ? { region } : {}) });
      if (r.people) return setPeople(r.people);
      if (r.error) return setNote(r.error === 'credentials' ? x.credentials : tsen.errors[r.error]);
      setPassword('');
      setPeople([]);
      setNote(r.warning ? tsen.errors[r.warning] : r.readings ? tsen.imported(r.readings) : x.nothing);
    });

  if (connected) {
    const since = status.lastReading ? Math.max(0, Math.floor((now - Date.parse(status.lastReading)) / 60_000)) : undefined;
    return (
      <>
        <Body style={{ color: c.success }}>{tsen.connected}</Body>
        {since === undefined || since > 20 ? (
          <Muted style={since === undefined ? undefined : { color: c.warn }}>{since === undefined ? x.nothing : tsen.late(since)}</Muted>
        ) : (
          <Row style={{ justifyContent: 'space-between' }}>
            <Muted>{tsen.last(t.ago(since))}</Muted>
            {status.lastValue ? <Mono>{`${num(formatGlucose(status.lastValue, unit))} ${unit}`}</Mono> : null}
          </Row>
        )}
        {note ? <Muted>{note}</Muted> : null}
        <Button
          variant="soft"
          icon="unlink-outline"
          label={tsen.disconnect}
          disabled={busy}
          style={{ alignSelf: 'flex-start' }}
          onPress={async () => (await ask(tsen.disconnectConfirm)) && void run(sensorDisconnect)}
        />
        <Muted style={{ fontSize: 13 }}>{tsen.unofficial}</Muted>
      </>
    );
  }

  return (
    <>
      {status?.status === 'error' && status.provider === provider ? <Body style={{ color: c.warn }}>{tsen.reconnect}</Body> : null}
      {x.steps.map((s) => (
        <Muted key={s}>{s}</Muted>
      ))}
      {provider === 'dexcom' ? (
        <View style={{ gap: space.sm }}>
          <Muted>{tsen.region}</Muted>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {REGIONS.map((r) => (
              <Chip key={r} label={tsen.regions[r]} on={r === region} onPress={() => setRegion(r)} />
            ))}
          </Row>
        </View>
      ) : null}
      <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Field label={x.username} value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoComplete="off" inputMode={provider === 'libre' ? 'email' : 'text'} />
        <Field label={tsen.password} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" />
      </Row>
      {people.length ? (
        <View style={{ gap: space.sm }}>
          <Body>{tsen.who}</Body>
          <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
            {people.map((p) => (
              <Button key={p.id} compact variant="soft" icon="person-outline" label={p.name} disabled={busy} onPress={() => void connect(p.id)} />
            ))}
          </Row>
        </View>
      ) : (
        <Button icon="link-outline" label={busy ? tsen.connecting : tsen.connect} disabled={busy || !username.trim() || !password} style={{ alignSelf: 'flex-start' }} onPress={() => void connect()} />
      )}
      {note ? <Body style={{ color: c.warn }}>{note}</Body> : null}
      <Muted style={{ fontSize: 13 }}>{x.privacy}</Muted>
      <Muted style={{ fontSize: 13 }}>{tsen.unofficial}</Muted>
    </>
  );
}
