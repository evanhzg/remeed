import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Public by design: the publishable key only reaches what row-level security
// allows, and every row in public.records is readable by its owner only.
// A build for dev.remeed.fr names its own database instead (scripts/preview.sh,
// deploy/dev-db); scripts/stamp-sw.js refuses a build that has the wrong one.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://fjhieonjifrtlmqpxpay.supabase.co';
export const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_OBzqYAajF2ubz3AWI-UFJQ_B0CmnBjt';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    // Back from Google & co, app/auth.tsx trades the code for a session itself (PKCE: the code alone is no use to anyone else).
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
  // Tells the server which record stores this version knows: 2 lists, 3 goals,
  // 4 check-ins (see the lists_guard, goals and care migrations).
  global: { headers: { 'x-remeed-client': '4' } },
});
