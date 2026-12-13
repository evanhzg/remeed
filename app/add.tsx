import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Eyebrow, Field, Row, Screen, Title, usePalette, type IconName } from '@/components/ui';
import { font, radius, space } from '@/constants/theme';
import { t, tName } from '@/lib/i18n';
import { TEMPLATES, useStore } from '@/lib/store';

export default function Add() {
  const c = usePalette();
  const add = useStore((s) => s.add);
  const [key, setKey] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [qty, setQty] = useState('');
  const tpl = TEMPLATES.find((x) => x.key === key);

  const save = () => {
    if (!tpl) return;
    const id = add(tpl, name || tName(tpl.name), Math.max(0, parseInt(qty, 10) || 0));
    router.replace(`/item/${id}`);
  };

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <Title>{t.add}</Title>
        <Button variant="ghost" icon="close" accessibilityLabel="close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
      </Row>
      <Eyebrow>{t.pickType}</Eyebrow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {TEMPLATES.map((x) => {
          const on = x.key === key;
          return (
            <Pressable
              key={x.key}
              onPress={() => {
                setKey(x.key);
                setName(x.name ? tName(x.name) : '');
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                paddingHorizontal: space.lg,
                height: 44,
                borderRadius: radius.pill,
                borderWidth: 1,
                borderColor: on ? c.accent : c.lineDefault,
                backgroundColor: on ? c.accent : c.bg,
              }}>
              <Ionicons name={x.icon as IconName} size={18} color={on ? c.onAccent : c.ink} />
              <Text style={{ fontFamily: font.textMedium, color: on ? c.onAccent : c.ink }}>{x.name ? tName(x.name) : t.custom}</Text>
            </Pressable>
          );
        })}
      </View>
      {tpl && (
        <View style={{ gap: space.lg }}>
          <Row style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Field label={t.name} value={name} onChangeText={setName} autoFocus={!tpl.name} />
            <Field label={`${t.qty} (${tpl.unit})`} value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder="0" style={{ maxWidth: 160 }} />
          </Row>
          <Button icon="checkmark" label={t.save} onPress={save} disabled={!name.trim()} />
        </View>
      )}
    </Screen>
  );
}
