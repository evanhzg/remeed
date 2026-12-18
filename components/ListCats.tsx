import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Sheet } from '@/components/GoalsBits';
import { Body, Button, Eyebrow, Field, Icon, Muted, Row, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { shelfPresets } from '@/lib/groceries';
import { isFr, tl } from '@/lib/i18n';
import { type Cat, type List, normalize } from '@/lib/lists';
import { useLists } from '@/lib/listsStore';

/** Which category a list shows, kept while the app is open. */
const scopes = new Map<string, string>();

export function useCatScope(list: List | undefined): [string | undefined, (s: string | undefined) => void] {
  const id = list?.id ?? '';
  const [scope, setScope] = useState(() => scopes.get(id));
  const known = scope && list?.cats?.some((c) => c.name === scope) ? scope : undefined;
  return [
    known,
    (s) => {
      if (s) scopes.set(id, s);
      else scopes.delete(id);
      setScope(s);
    },
  ];
}

/** "Tout", then each category: what the list shows, and where new entries go. */
export function CatBar({ cats, scope, onScope }: { cats: Cat[]; scope?: string; onScope: (s: string | undefined) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingVertical: 2 }}>
      <Chip label={tl.all} on={!scope} onPress={() => onScope(undefined)} />
      {cats.map((c) => (
        <Chip key={c.name} label={c.name} on={scope === c.name} onPress={() => onScope(scope === c.name ? undefined : c.name)} />
      ))}
    </ScrollView>
  );
}

/** Make, rename, order and delete a list's categories, and the sub-categories of each. */
export function CatSheet({ list, open, onClose }: { list: List; open: boolean; onClose: () => void }) {
  const cats = list.cats ?? [];
  const [openCat, setOpenCat] = useState<string | undefined>(cats.length === 1 ? cats[0].name : undefined);
  const [name, setName] = useState('');
  const create = () => {
    const before = cats.length;
    useLists.getState().addCat(list.id, name);
    const after = useLists.getState().lists.find((l) => l.id === list.id)?.cats ?? [];
    if (after.length > before) setOpenCat(after[after.length - 1].name);
    setName('');
  };
  return (
    <Sheet open={open} title={tl.cats} onClose={onClose} testID="cats-sheet">
      <View style={{ gap: space.lg }}>
        <Muted style={{ fontSize: 14 }}>{tl.catsHint}</Muted>
        {cats.map((c, i) => (
          <CatEditor
            key={c.name}
            list={list}
            cat={c}
            first={i === 0}
            last={i === cats.length - 1}
            open={openCat === c.name}
            onToggle={() => setOpenCat(openCat === c.name ? undefined : c.name)}
            onRenamed={(to) => setOpenCat(to)}
          />
        ))}
        <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
          <Field label={tl.newCat} value={name} onChangeText={setName} onSubmitEditing={create} placeholder={list.kind === 'groceries' ? tl.catPlaceholder : tl.catPlaceholderOther} />
          <Button icon="add" accessibilityLabel={tl.newCat} disabled={!name.trim()} onPress={create} />
        </Row>
      </View>
    </Sheet>
  );
}

function CatEditor({ list, cat, first, last, open, onToggle, onRenamed }: { list: List; cat: Cat; first: boolean; last: boolean; open: boolean; onToggle: () => void; onRenamed: (to: string) => void }) {
  const c = usePalette();
  const subs = cat.subs ?? [];
  const [title, setTitle] = useState(cat.name);
  const [sub, setSub] = useState('');
  const [armed, setArmed] = useState(false);
  useEffect(() => setTitle(cat.name), [cat.name]);
  const s = useLists.getState();
  const rename = () => {
    if (title.trim() === cat.name) return;
    s.renameCat(list.id, cat.name, title);
    const now = useLists.getState().lists.find((l) => l.id === list.id)?.cats ?? [];
    const renamed = now.find((x) => !list.cats?.some((o) => o.name === x.name));
    if (renamed) onRenamed(renamed.name);
    else setTitle(cat.name);
  };
  const addSub = (n: string) => {
    s.addSub(list.id, cat.name, n);
    setSub('');
  };
  const typed = normalize(sub);
  const presets = list.kind === 'groceries' ? shelfPresets(isFr).filter((p) => !subs.some((x) => normalize(x) === normalize(p)) && (!typed || normalize(p).startsWith(typed))) : [];

  return (
    <View testID="cat" style={{ gap: space.sm, borderBottomWidth: 1, borderBottomColor: c.line, paddingBottom: space.md }}>
      <Row style={{ gap: 2 }}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${cat.name}, ${tl.subCount(subs.length)}`}
          onPress={onToggle}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: size.tap }}>
          <Icon name={open ? 'chevron-down' : 'chevron-forward'} size={18} color={c.muted} />
          <Body numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.textMedium }}>{cat.name}</Body>
          <Text style={{ fontFamily: font.mono, fontSize: 12, color: c.muted }}>{tl.subCount(subs.length)}</Text>
        </Pressable>
        <Button compact variant="ghost" icon="arrow-up" accessibilityLabel={`${tl.up} : ${cat.name}`} disabled={first} onPress={() => s.moveCat(list.id, cat.name, -1)} />
        <Button compact variant="ghost" icon="arrow-down" accessibilityLabel={`${tl.down} : ${cat.name}`} disabled={last} onPress={() => s.moveCat(list.id, cat.name, 1)} />
      </Row>
      {open && (
        <View style={{ gap: space.md, paddingLeft: space.lg }}>
          <Row>
            <Field label={tl.catName} value={title} onChangeText={setTitle} onBlur={rename} onSubmitEditing={rename} />
          </Row>
          <View style={{ gap: space.xs }}>
            <Eyebrow>{tl.subs}</Eyebrow>
            {subs.length === 0 && <Muted style={{ fontSize: 13 }}>{tl.noSubs}</Muted>}
            <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
              {subs.map((x) => (
                <View key={x} style={{ flexDirection: 'row', alignItems: 'center', borderRadius: radius.pill, backgroundColor: c.bgMuted, paddingLeft: space.md }}>
                  <Text style={{ fontFamily: font.text, fontSize: 14, color: c.ink }}>{x}</Text>
                  <Button compact variant="ghost" icon="close" accessibilityLabel={tl.removeSub(x)} onPress={() => s.removeSub(list.id, cat.name, x)} />
                </View>
              ))}
            </Row>
          </View>
          <Row style={{ alignItems: 'flex-end', gap: space.sm }}>
            <Field label={tl.newSub} value={sub} onChangeText={setSub} onSubmitEditing={() => addSub(sub)} />
            <Button icon="add" accessibilityLabel={tl.newSub} disabled={!sub.trim()} onPress={() => addSub(sub)} />
          </Row>
          {presets.length > 0 && (
            <View style={{ gap: space.xs }}>
              <Eyebrow>{tl.presets}</Eyebrow>
              <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                {presets.map((p) => (
                  <Pressable key={p} accessibilityRole="button" accessibilityLabel={tl.addSub(p)} onPress={() => addSub(p)} style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.lineDefault }}>
                    <Text style={{ fontFamily: font.text, fontSize: 13, color: c.ink2 }}>+ {p}</Text>
                  </Pressable>
                ))}
              </Row>
            </View>
          )}
          <Button
            compact
            variant="danger"
            icon="trash-outline"
            label={armed ? tl.confirmRemoveCat : tl.removeCat(cat.name)}
            onPress={() => (armed ? s.removeCat(list.id, cat.name) : setArmed(true))}
            style={{ alignSelf: 'flex-start' }}
          />
          {armed && <Muted style={{ fontSize: 13 }}>{tl.removeCatHint}</Muted>}
        </View>
      )}
    </View>
  );
}
