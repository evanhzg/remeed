import { type Href, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Prop3D } from '@/components/Prop3D';
import { ScopeChips } from '@/components/CircleCard';
import { Body, Button, Card, Eyebrow, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { allowedNotify } from '@/lib/circle';
import { circlesIBelong, myCircle, type Person, removeShare, updateShare, useMe } from '@/lib/circleApi';
import { tcircle, ts } from '@/lib/i18n';

const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** Circles I belong to (with my notification choices) and my own circle. */
export default function Circles() {
  const me = useMe();
  return (
    <Screen>
      <PageHeader back title={tcircle.circlesTitle} onClose={back} />
      {me === null && (
        <Card style={{ gap: space.md }}>
          <Muted>{tcircle.signInFirst}</Muted>
          <Button variant="soft" icon="settings-outline" label={ts.title} onPress={() => router.push('/settings/circle' as Href)} />
        </Card>
      )}
      {me && <Lists me={me.id} />}
    </Screen>
  );
}

function Lists({ me }: { me: string }) {
  const c = usePalette();
  const [owners, setOwners] = useState<Person[] | null>(null);
  const [mine, setMine] = useState<Person[]>([]);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([circlesIBelong(me), myCircle(me)]);
      setOwners(a);
      setMine(b);
      setError('');
    } catch {
      setError(tcircle.loadFailed);
    }
  }, [me]);
  useEffect(() => void refresh(), [refresh]);

  const act = (fn: () => Promise<void>) => fn().then(refresh, () => setError(tcircle.error));

  return (
    <>
      {error ? <Muted style={{ color: c.danger }}>{error}</Muted> : null}
      <Eyebrow>{tcircle.iBelong}</Eyebrow>
      {owners?.length === 0 && <Muted>{tcircle.noneBelong}</Muted>}
      {owners?.map((o) => {
        const name = o.name || tcircle.someone;
        return (
          <Card key={o.owner_id} style={{ gap: space.md }} testID="circle-owner">
            <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 160 }}>
                <Body style={{ fontSize: 18 }}>{name}</Body>
                <Muted>
                  {o.scopes.map((s) => tcircle.scopeShort[s]).join(' · ')} — {tcircle.roleOf(o.role)}
                </Muted>
              </View>
              <Button icon="arrow-forward" label={tcircle.open} onPress={() => router.push(`/circle/${o.owner_id}` as Href)} />
            </Row>
            {allowedNotify(o).length > 0 && (
              <>
                <Muted>{tcircle.notifications}</Muted>
                <ScopeChips short allowed={allowedNotify(o)} value={o.notify} onChange={(notify) => void act(() => updateShare(o.owner_id, me, { notify }))} />
                <Muted style={{ fontSize: 13 }}>{tcircle.notifyHint}</Muted>
              </>
            )}
            <Row>
              <Button
                compact
                variant="ghost"
                icon="exit-outline"
                label={tcircle.leave}
                onPress={() => {
                  if (window.confirm(tcircle.leaveConfirm(name))) void act(() => removeShare(o.owner_id, me));
                }}
              />
            </Row>
          </Card>
        );
      })}

      <Eyebrow>{tcircle.mine}</Eyebrow>
      <Card style={{ gap: space.md }}>
        {mine.length === 0 ? (
          <Row>
            <Prop3D scene="circle" size={104} count={3} />
            <Muted style={{ flex: 1 }}>{tcircle.noOne}</Muted>
          </Row>
        ) : mine.map((p) => (
          <Body key={p.member_id}>
            {p.name || tcircle.someone} <Muted>— {p.scopes.map((s) => tcircle.scopeShort[s]).join(' · ')}, {tcircle.roleOf(p.role)}</Muted>
          </Body>
        ))}
        <Button variant="soft" icon="settings-outline" label={tcircle.manage} onPress={() => router.push('/settings/circle' as Href)} />
      </Card>
    </>
  );
}
