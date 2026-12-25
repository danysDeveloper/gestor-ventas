import { createClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

// Cliente único de Supabase. Usa la anon key pública (segura gracias a RLS).
// NUNCA usar la service_role key en el frontend.
export const supabase = createClient(
  environment.supabaseUrl,
  environment.supabaseAnonKey,
);
