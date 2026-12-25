import type { Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Chip } from '@/components/diabetes';
import { Sheet } from '@/components/GoalsBits';
import { DateField } from '@/components/DateField';
import { Body, Button, Card, Eyebrow, Field, goBack, Muted, PageHeader, Row, Screen, usePalette } from '@/components/ui';
import { space } from '@/constants/theme';
import { saveFile } from '@/lib/backup';
import { COST_KINDS, type Cost, type CostKind, costsCsv, parseEuros, totals, typedEuros, yearsOf } from '@/lib/costs';
import { useCosts } from '@/lib/costsStore';
import { euros, tcost } from '@/lib/costsText';
import { isFr } from '@/lib/i18n';
import { dayOf } from '@/lib/itemTypes';
import { useToast } from '@/lib/toast';

/** What was paid for health, and the refunds from the Assurance Maladie and the mutuelle. */
export default function Costs() {
  const c = usePalette();
  const today = dayOf(Date.now());
  const thisYear = Number(today.slice(0, 4));
  const costs = useCosts((s) => s.costs) ?? [];
  const years = yearsOf(costs, thisYear);
  const [year, setYear] = useState(thisYear);
  const [form, setForm] = useState<Cost | 'new' | null>(null);
  const sum = useMemo(() => totals(costs, year, today), [costs, year, today]);
  const shown = costs.filter((x) => x.day.startsWith(`${year}-`));

  const Figure = ({ label, value, id }: { label: string; value: number; id: string }) => (
    <View testID={`cost-${id}`} style={{ minWidth: 130, flex: 1, gap: 2 }}>
      <Muted style={{ fontSize: 13 }}>{label}</Muted>
      <Body style={{ fontSize: 20, fontWeight: '600' }}>{euros(value)}</Body>
    </View>
  );
  const Refund = ({ x, who }: { x: Cost; who: 'secu' | 'mut' }) => {
    const amount = x[who];
    if (!amount) return null;
    const got = !!x[who === 'secu' ? 'secuOk' : 'mutOk'];
    const name = who === 'secu' ? tcost.secu : tcost.mut;
    return (
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: got }}
        accessibilityLabel={tcost.mark(name, euros(amount), got)}
        onPress={() => useCosts.getState().patch(x.id, who === 'secu' ? { secuOk: !got } : { mutOk: !got })}
        style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: got ? c.accent : c.line, backgroundColor: got ? c.accentSoft : 'transparent' }}
      >
        <Muted style={{ fontSize: 13, color: got ? c.accentText : c.muted }}>{`${name} ${euros(amount)} · ${got ? `✓ ${tcost.got}` : tcost.wait}`}</Muted>
      </Pressable>
    );
  };

  return (
    <Screen>
      <PageHeader title={tcost.title} onClose={() => goBack('/follow' as Href)} />
      <Body>{tcost.intro}</Body>
      {years.length > 1 ? (
        <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
          {years.map((y) => (
            <Chip key={y} label={String(y)} on={y === year} onPress={() => setYear(y)} />
          ))}
        </Row>
      ) : null}
      <Card testID="cost-totals" style={{ gap: space.md }}>
        <Eyebrow>{String(year)}</Eyebrow>
        <Row style={{ flexWrap: 'wrap', gap: space.md }}>
          <Figure id="paid" label={tcost.paid} value={sum.paid} />
          <Figure id="refunded" label={tcost.refunded} value={sum.secu + sum.mut} />
          <Figure id="awaited" label={tcost.awaited} value={sum.awaited} />
          <Figure id="left" label={tcost.left} value={sum.left} />
        </Row>
        <Muted style={{ fontSize: 13 }}>{tcost.split(euros(sum.secu), euros(sum.mut))}</Muted>
        {sum.late ? <Body testID="cost-late">{tcost.late(sum.late)}</Body> : null}
      </Card>
      <Row style={{ flexWrap: 'wrap', gap: space.sm }}>
        <Button icon="add" label={tcost.add} onPress={() => setForm('new')} />
        {Platform.OS === 'web' && shown.length ? (
          <Button
            variant="soft"
            icon="download-outline"
            label={tcost.csv}
            onPress={() => void saveFile(new File(['\ufeff' + costsCsv(costs, year, tcost.csvHead, tcost.kinds, isFr)], tcost.csvName(year), { type: 'text/csv' }))}
          />
        ) : null}
      </Row>
      {shown.length ? (
        shown.map((x) => (
          <Card key={x.id} testID="cost-row" style={{ gap: space.sm }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${tcost.edit}: ${x.what || tcost.kinds[x.kind]}`} onPress={() => setForm(x)} style={{ gap: 2 }}>
              <Body>{x.what || tcost.kinds[x.kind]}</Body>
              <Muted style={{ fontSize: 13 }}>{`${tcost.kinds[x.kind]} · ${tcost.row(x.day, euros(x.paid))}`}</Muted>
            </Pressable>
            {x.secu || x.mut ? (
              <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
                <Refund x={x} who="secu" />
                <Refund x={x} who="mut" />
              </Row>
            ) : null}
          </Card>
        ))
      ) : (
        <Muted>{tcost.empty}</Muted>
      )}
      <Muted style={{ fontSize: 13 }}>{tcost.ald}</Muted>
      {form ? <CostForm cost={form === 'new' ? undefined : form} onClose={() => setForm(null)} /> : null}
    </Screen>
  );
}

function CostForm({ cost, onClose }: { cost?: Cost; onClose: () => void }) {
  const [f, setF] = useState({ day: cost?.day ?? dayOf(Date.now()), what: cost?.what ?? '', kind: cost?.kind ?? ('visit' as CostKind), paid: typedEuros(cost?.paid, isFr), secu: typedEuros(cost?.secu, isFr), mut: typedEuros(cost?.mut, isFr) });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const paid = parseEuros(f.paid);
  const opt = (s: string) => (s.trim() ? parseEuros(s) : undefined);
  const secu = opt(f.secu);
  const mut = opt(f.mut);
  const bad = (f.paid.trim() && paid === null) || secu === null || mut === null;
  const ok = paid !== null && !bad;
  return (
    <Sheet open title={cost ? tcost.edit : tcost.add} onClose={onClose} testID="cost-form">
      <View style={{ gap: space.md }}>
        <DateField label={tcost.when} value={f.day} onChange={(day) => set({ day })} />
        <Field label={tcost.what} value={f.what} onChangeText={(what) => set({ what })} placeholder={tcost.whatPh} maxLength={80} />
        <Row style={{ flexWrap: 'wrap', gap: space.xs }}>
          {COST_KINDS.map((k) => (
            <Chip key={k} label={tcost.kinds[k]} on={f.kind === k} onPress={() => set({ kind: k })} />
          ))}
        </Row>
        <Field label={tcost.paidField} value={f.paid} onChangeText={(v) => set({ paid: v })} keyboardType="decimal-pad" inputMode="decimal" />
        <Field label={tcost.secuField} value={f.secu} onChangeText={(v) => set({ secu: v })} keyboardType="decimal-pad" inputMode="decimal" placeholder={tcost.optional} />
        <Field label={tcost.mutField} value={f.mut} onChangeText={(v) => set({ mut: v })} keyboardType="decimal-pad" inputMode="decimal" placeholder={tcost.optional} />
        {bad ? <Muted role="alert">{tcost.bad}</Muted> : null}
        <Button
          icon="checkmark"
          label={tcost.save}
          disabled={!ok}
          onPress={() => {
            // A refund amount changed is no longer the one received.
            const keep = (amount: number | undefined, was: number | undefined, got: boolean | undefined) => (amount !== undefined && amount === was && got ? true : undefined);
            // `ok` rules out null amounts.
            const s2 = secu ?? undefined;
            const m2 = mut ?? undefined;
            useCosts.getState().save({ id: cost?.id, day: f.day, what: f.what.trim(), kind: f.kind, paid: paid!, secu: s2, mut: m2, secuOk: keep(s2, cost?.secu, cost?.secuOk), mutOk: keep(m2, cost?.mut, cost?.mutOk) });
            onClose();
          }}
        />
        {cost ? (
          <Button
            variant="danger"
            icon="trash-outline"
            label={tcost.remove}
            onPress={() => {
              const gone = useCosts.getState().remove(cost.id);
              onClose();
              if (gone) useToast.getState().show({ text: tcost.removed, action: tcost.undo, onUndo: () => void useCosts.getState().save(gone) });
            }}
          />
        ) : null}
      </View>
    </Sheet>
  );
}
