import { requireConsent } from './consentStore';
import { isFr } from './i18n';
import { SITE } from './site';
import { SUPABASE_URL, supabase } from './supabase';
import { widgetScript } from './widgetScript';

// iOS widget: a random token per widget, of which only the SHA-256 is stored.

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function sha256Hex(s: string) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** A new widget's token and script; nothing is saved until `registerWidget`. Synchronous, so the copy stays in the tap. */
export function newWidget(): { token: string; script: string } {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const appUrl = `${SITE}/`;
  return { token, script: widgetScript({ feedUrl: `${SUPABASE_URL}/functions/v1/widget`, token, appUrl, lang: isFr ? 'fr' : 'en' }) };
}

export async function registerWidget(token: string) {
  await requireConsent();
  const { error } = await supabase.from('widget_tokens').insert({
    hash: await sha256Hex(token),
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
    lang: isFr ? 'fr' : 'en',
  });
  if (error) throw error;
}

export type WidgetInfo = { created_at: string; last_used_at: string | null };

export async function listWidgets(): Promise<WidgetInfo[]> {
  const { data, error } = await supabase.from('widget_tokens').select('created_at,last_used_at').order('created_at');
  if (error) throw error;
  return data as WidgetInfo[];
}

/** Every widget of this account stops working. */
export async function revokeWidgets() {
  // Row-level security limits this to the account's own widgets.
  const { error } = await supabase.from('widget_tokens').delete().neq('hash', '');
  if (error) throw error;
}
