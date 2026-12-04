import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

const hasRealEnv =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl!.includes('your-project-ref') &&
  !supabaseAnonKey!.includes('your-supabase-anon');

export const isSupabaseConfigured = hasRealEnv;

export const supabase: SupabaseClient | null = hasRealEnv
  ? createClient(supabaseUrl!, supabaseAnonKey!)
  : null;
