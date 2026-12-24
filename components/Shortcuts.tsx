import { useState } from 'react';
import { View } from 'react-native';
import { useUsualMeals } from '@/components/QuickLog';
import { Body, Button, Card, H2, Muted, Row } from '@/components/ui';
import { font, space } from '@/constants/theme';
import { t } from '@/lib/i18n';
import { quickLink } from '@/lib/quickLink';
import { copyText } from '@/lib/device';

/** Réglages → Raccourcis: ready-made links into the log, and how to put one on the phone. */
export function Shortcuts() {
  const s = t.quickLog.shortcuts;
  const { usual } = useUsualMeals();
  const [copied, setCopied] = useState('');
  const origin = typeof location === 'undefined' ? 'https://remeed.fr' : location.origin;
  const links = [
    { name: s.glucose, url: quickLink(origin, { focus: 'glucose' }) },
    { name: s.carbs, url: quickLink(origin, { focus: 'carbs' }) },
    { name: s.rapid, url: quickLink(origin, { insulin: 'rapid' }) },
    { name: s.basal, url: quickLink(origin, { insulin: 'basal' }) },
    ...usual.map((m) => ({ name: s.meal(m.name), url: quickLink(origin, { carbs: m.carbs, note: m.name, save: 1 }) })),
  ];
  const copy = (url: string) => void copyText(url).then((ok) => ok && setCopied(url));
  const steps = (title: string, list: readonly string[], note: string) => (
    <Card style={{ gap: space.sm }}>
      <H2>{title}</H2>
      {list.map((step, i) => (
        <Body key={step}>{`${i + 1}. ${step}`}</Body>
      ))}
      <Muted>{note}</Muted>
    </Card>
  );
  return (
    <>
      <Muted>{s.intro}</Muted>
      <Card style={{ gap: space.md }}>
        <H2>{s.links}</H2>
        {links.map((l) => (
          <Row key={l.url} style={{ gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Body>{l.name}</Body>
              <Muted selectable style={{ fontSize: 12, fontFamily: font.mono }}>{l.url}</Muted>
            </View>
            <Button compact variant="soft" label={copied === l.url ? s.copied : s.copy} accessibilityLabel={copied === l.url ? s.copied : s.copyName(l.name)} onPress={() => copy(l.url)} />
          </Row>
        ))}
      </Card>
      {steps(s.iphone, s.iphoneSteps, s.iphoneNote)}
      {steps(s.android, s.androidSteps, s.androidNote)}
      <Card style={{ gap: space.sm }}>
        <H2>{s.build}</H2>
        <Muted selectable style={{ fontSize: 12, fontFamily: font.mono }}>{`${origin}/log?carbs=45&insulin=4.5&type=rapid&glucose=142&note=…&save=1`}</Muted>
        <Body>{s.buildText}</Body>
      </Card>
    </>
  );
}
