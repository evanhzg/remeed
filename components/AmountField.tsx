import { type ComponentProps, useId } from 'react';
import { Platform, View } from 'react-native';
import { Field, Muted, usePalette } from '@/components/ui';
import { num, tval } from '@/lib/i18n';
import { MAX_AMOUNT, readAmount, type Rule } from '@/lib/input';

/** A number field that says why what was typed can't be saved. */
export function AmountField({ rule = {}, whyWhole, style, ...p }: ComponentProps<typeof Field> & { rule?: Rule; /** In place of the plain "whole number" message. */ whyWhole?: string }) {
  const { error } = readAmount(p.value, rule);
  const said = !error ? null : error === 'whole' && whyWhole ? whyWhole : error === 'max' ? tval.max(num(rule.max ?? MAX_AMOUNT)) : tval[error];
  return (
    <ErrorUnder error={said}>
      {(tied) => <Field keyboardType={rule.whole ? 'number-pad' : 'decimal-pad'} inputMode={rule.whole ? 'numeric' : 'decimal'} {...p} {...tied} style={style} />}
    </ErrorUnder>
  );
}

/**
 * A field with a message below it. `children` puts the given props on its input, so that a
 * screen reader coming back to the field hears that it is refused, and why.
 */
export function ErrorUnder({ error, children }: { error: string | null; children: (tied: object) => React.ReactNode }) {
  const c = usePalette();
  const id = useId();
  const tied = !error ? {} : Platform.OS === 'web' ? { 'aria-invalid': true, 'aria-describedby': id } : { accessibilityHint: error };
  return (
    <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
      {/* A row of its own: the field's flex stays horizontal. */}
      <View style={{ flexDirection: 'row' }}>{children(tied)}</View>
      {error ? (
        <Muted nativeID={id} role="alert" style={{ color: c.danger, fontSize: 13 }}>
          {error}
        </Muted>
      ) : null}
    </View>
  );
}
