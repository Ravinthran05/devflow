import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const supabaseConfigState = !supabaseUrl && !supabaseAnonKey
  ? 'local'
  : supabaseUrl && supabaseAnonKey
    ? 'configured'
    : 'incomplete'

export const supabase = supabaseConfigState === 'configured'
  ? createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
  : null
