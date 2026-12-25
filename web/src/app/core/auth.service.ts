import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, BehaviorSubject } from 'rxjs';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase.client';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly router = inject(Router);

  private readonly _user$ = new BehaviorSubject<User | null>(null);
  private readonly _session$ = new BehaviorSubject<Session | null>(null);

  readonly user$: Observable<User | null> = this._user$.asObservable();
  readonly session$: Observable<Session | null> = this._session$.asObservable();

  constructor() {
    // Estado inicial desde la sesión persistida
    supabase.auth.getSession().then(({ data }) => {
      this._session$.next(data.session);
      this._user$.next(data.session?.user ?? null);
    });

    supabase.auth.onAuthStateChange((_event, session) => {
      this._session$.next(session);
      this._user$.next(session?.user ?? null);
    });
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw error;
    }
  }

  async signOut(): Promise<void> {
    const { error } = await supabase.auth.signOut();
    if (error) {
      throw error;
    }
    await this.router.navigate(['/login']);
  }
}
