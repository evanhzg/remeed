import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

// Public by design: the publishable key only reaches what row-level security
// allows, and every row in public.records is readable by its owner only.
// A build for dev.remeed.fr names its own database instead (scripts/preview.sh,
// .env.dev.local); scripts/stamp-sw.js refuses a build that has the wrong one.
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://fjhieonjifrtlmqpxpay.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_KEY || 'sb_publishable_OBzqYAajF2ubz3AWI-UFJQ_B0CmnBjt';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: AsyncStorage,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  // Tells the server which record stores this version knows: 2 lists, 3 goals,
  // 4 check-ins (see the lists_guard, goals and care migrations).
  global: { headers: { 'x-remeed-client': '4' } },
});
