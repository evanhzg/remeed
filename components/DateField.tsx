// The app's date inputs, in one place. Both hand back 'YYYY-MM-DD', or the text as typed when it
// can't be read, so a form refuses it with `badDay` (lib/itemTypes.ts) instead of dropping it.

import { createElement, useState } from 'react';
import { Platform, View } from 'react-native';
import { ErrorUnder } from '@/components/AmountField';
import { Field, Mono, usePalette } from '@/components/ui';
import { font, radius, size, space } from '@/constants/theme';
import { longPast, readExpiry, showExpiry } from '@/lib/expiry';
import { tval } from '@/lib/i18n';
import { badDay, parseDay } from '@/lib/itemTypes';

/** A day picker: the browser's date input on web, YYYY-MM-DD text on native. */
export function DateField({ label, value, onChange, onFocus, onBlur, max }: { label: string; value: string; onChange: (day: string) => void; onFocus?: () => void; onBlur?: () => void; max?: string }) {
  const c = usePalette();
  // A date that can't be read says so instead of being dropped.
  const error = badDay(value) ? tval.date : null;
  if (Platform.OS !== 'web')
    return (
      <ErrorUnder error={error}>
        {(tied) => <Field label={label} value={value} onChangeText={onChange} onFocus={onFocus} onBlur={onBlur} keyboardType="numbers-and-punctuation" placeholder="2026-12-31" {...tied} />}
      </ErrorUnder>
    );
  return (
    <ErrorUnder error={error}>
      {(tied) => (
        <View style={{ gap: 6, flex: 1, minWidth: 140 }}>
          <Mono style={{ fontSize: 11, color: c.muted, textTransform: 'uppercase', letterSpacing: 1 }}>{label}</Mono>
          {createElement('input', {
            type: 'date',
            'aria-label': label,
            ...tied,
            value,
            max,
            onChange: (e: { target: { value: string } }) => onChange(e.target.value),
            onFocus,
            onBlur,
            style: {
              minHeight: size.tap,
              padding: `0 ${space.md}px`,
              borderRadius: radius.md,
              border: `1px solid ${c.lineDefault}`,
              background: c.surface,
              color: c.ink,
              fontSize: 16,
              fontFamily: font.text,
              colorScheme: 'light dark',
            },
          })}
        </View>
      )}
    </ErrorUnder>
  );
}

/**
 * An expiry date as printed on a box, typed: month and year (03/2027: the month's last day) or a
 * full day (31/03/2027), with or without separators, so a digit keypad is enough.
 */
export function ExpiryField({ label, value, onChange, onSubmitEditing }: { label: string; value: string; onChange: (day: string) => void; onSubmitEditing?: () => void }) {
  const [typed, setTyped] = useState<{ text: string; out: string } | null>(null);
  const [focused, setFocused] = useState(false);
  // While typing, the text stays as typed; once left, a readable one is written one way.
  const text = typed && typed.out === value && (focused || !readExpiry(typed.text)) ? typed.text : showExpiry(value);
  // A date already stored is not questioned.
  const refused = parseDay(value) === null && !!text.trim() && !readExpiry(text) && (!focused || text.length >= 8);
  return (
    <ErrorUnder error={!refused ? null : longPast(text) ? tval.expiryPast : tval.expiryBad}>
      {(tied) => (
        <Field
          label={label}
          value={text}
          onChangeText={(next) => {
            // A refused date must not pass for a stored one.
            const out = readExpiry(next) ?? (parseDay(next) === null ? next : `${next} ?`);
            setTyped({ text: next, out });
            onChange(out);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={onSubmitEditing}
          inputMode="numeric"
          placeholder={tval.expiryHint}
          maxLength={10}
          {...tied}
        />
      )}
    </ErrorUnder>
  );
}
