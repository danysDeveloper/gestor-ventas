import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { supabase } from './supabase.client';

// Requiere sesión activa; sin sesión redirige a /login.
export const authGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    return true;
  }
  return router.createUrlTree(['/login']);
};
