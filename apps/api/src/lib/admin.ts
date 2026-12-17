import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SECRET_KEY?.trim();
export const db = url && key ? createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
}) : null;
