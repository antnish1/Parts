import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { UserProfile, UserRole } from './roleGuards';

type ProfileRow = {
  id: string;
  full_name: string | null;
  branch: string | null;
  role: UserRole | null;
  is_active: boolean | null;
};

function loginIdFromSession(session: Session | null) {
  const email = session?.user?.email ?? '';
  return email.includes('@portal.local') ? email.split('@')[0].trim().toUpperCase() : '';
}

async function loadProfile(session: Session | null): Promise<UserProfile | null> {
  if (!session?.user?.id) return null;

  const { data, error } = await supabase
    .from('portal_profiles')
    .select('id, full_name, branch, role, is_active')
    .eq('auth_user_id', session.user.id)
    .maybeSingle<ProfileRow>();

  if (error) console.error('Failed to load auth profile', error);

  let profile = data;
  const loginId = loginIdFromSession(session);

  if (!profile && loginId) {
    const { data: loginProfile, error: loginProfileError } = await supabase
      .from('portal_profiles')
      .select('id, full_name, branch, role, is_active')
      .ilike('legacy_user_id', loginId)
      .maybeSingle<ProfileRow>();

    if (loginProfileError) console.error('Failed to load auth profile by login id', loginProfileError);
    profile = loginProfile ?? null;
  }

  if (!profile) {
    return {
      id: session.user.id,
      fullName: session.user.email ?? 'Authenticated User',
      branch: 'Unassigned',
      role: 'viewer',
      isActive: true,
    };
  }

  return {
    id: profile.id,
    fullName: profile.full_name ?? session.user.email ?? 'Authenticated User',
    branch: profile.branch ?? 'Unassigned',
    role: profile.role ?? 'viewer',
    isActive: profile.is_active ?? false,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    let lastUserId: string | null | undefined;
    let requestId = 0;
    const applySession = (nextSession: Session | null) => {
      const nextId = nextSession?.user?.id ?? null;
      if (lastUserId === nextId) return;
      lastUserId = nextId;
      const currentRequest = ++requestId;
      void loadProfile(nextSession).then((nextProfile) => {
        if (!isMounted || currentRequest !== requestId) return;
        setSession(nextSession);
        setProfile(nextProfile);
        setIsLoading(false);
      }).catch((error) => {
        console.error('Auth initialization failed', error);
        if (!isMounted || currentRequest !== requestId) return;
        setSession(nextSession);
        setProfile(null);
        setIsLoading(false);
      });
    };
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      applySession(nextSession);
    });
    void supabase.auth.getSession().then(({ data }) => applySession(data.session ?? null)).catch((error) => {
      console.error('Session initialization failed', error);
      if (isMounted && lastUserId === undefined) { setIsLoading(false); }
    });

    return () => {
      isMounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const role = useMemo<UserRole | null>(() => profile?.role ?? null, [profile]);

  const value = useMemo(() => ({ session, profile, role, isAuthenticated: Boolean(session && profile?.isActive), isLoading }), [session, profile, role, isLoading]);
  return createElement(AuthContext.Provider, { value }, children);
}

const AuthContext = createContext<{
  session: Session | null;
  profile: UserProfile | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
} | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
