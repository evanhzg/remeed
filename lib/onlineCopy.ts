import { dayKey } from './diabetes';
import { supabase } from './supabase';

// A copy of everything the account holds online (GDPR art. 15 and 20), as one JSON file. The backup of
// lib/backup.ts is what this device holds; messages, photos and old sensor readings are only here.

const PAGE = 1000;

/** `onCount`: how many records and photos were read so far. Throws rather than make an incomplete file. */
export async function onlineCopy(onCount: (n: number) => void): Promise<File> {
  const { data: session } = await supabase.auth.getSession();
  const me = session.session?.user;
  if (!me) throw new Error('signed out');
  const { data: rest, error } = await supabase.rpc('export_stored');
  if (error) throw error;
  if (!rest || typeof rest !== 'object') throw new Error('export: empty');

  // Who last opened what, on both sides (share_views): read directly, as its own rules allow. Its table comes with another migration.
  const views = await supabase.from('share_views').select('owner_id,member_id,scope,seen_at');
  if (views.error && views.error.code !== 'PGRST205' && views.error.code !== '42P01') throw views.error;

  // Written piece by piece: years of sensor readings and hundreds of photos don't fit twice in a phone's memory.
  const parts: string[] = [`{"account":${JSON.stringify({ email: me.email, created_at: me.created_at })},"stored":${JSON.stringify(rest)},"last_visits":${JSON.stringify(views.data ?? [])},"records":[`];
  let n = 0;
  for (;;) {
    const { data, error: e, count } = await supabase
      .from('records')
      .select('store,id,data,updated_at', { count: 'exact' })
      .eq('user_id', me.id)
      .eq('deleted', false)
      .order('store')
      .order('id')
      .range(n, n + PAGE - 1);
    if (e) throw e;
    if (data.length) parts.push((n ? ',' : '') + data.map((r) => JSON.stringify(r)).join(','));
    n += data.length;
    onCount(n);
    if (n >= (count ?? 0)) break;
    if (!data.length) throw new Error('export: rows missing');
  }
  parts.push('],"photos":[');
  const photos = ((rest as { messages?: { id: string; photo?: boolean }[] }).messages ?? []).filter((m) => m.photo);
  let written = 0;
  for (const [i, m] of photos.entries()) {
    const { data, error: e } = await supabase.rpc('export_photo', { p_message: m.id });
    if (e) throw e;
    // Null: deleted since the list was read.
    if (data) parts.push((written++ ? ',' : '') + JSON.stringify(data));
    onCount(n + i + 1);
  }
  parts.push(']}');
  return new File(parts, `remeed-en-ligne-${dayKey(new Date())}.json`, { type: 'application/json' });
}
