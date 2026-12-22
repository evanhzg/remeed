import { requireConsent } from './consentStore';
import { supabase } from './supabase';
import { syncNow } from './sync';
import type { DexcomRegion, Followed, Provider, SensorError } from './sensorParse';

// Connects a Dexcom or LibreLinkUp account through the sensor function: the
// password goes there once, over HTTPS, and is never kept on this device.

export type ConnectResult = { ok?: boolean; readings?: number; people?: Followed[]; error?: SensorError; warning?: SensorError };

export async function sensorConnect(p: { provider: Provider; username: string; password: string; region?: DexcomRegion; person?: string }): Promise<ConnectResult> {
  await requireConsent();
  const { data, error } = await supabase.functions.invoke('sensor', { body: { action: 'connect', ...p } });
  if (error) throw error;
  const r = data as ConnectResult;
  if (r.ok) await syncNow();
  return r;
}

export async function sensorDisconnect() {
  const { error } = await supabase.functions.invoke('sensor', { body: { action: 'disconnect' } });
  if (error) throw error;
  await syncNow();
}
