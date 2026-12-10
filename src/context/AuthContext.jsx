import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { isSeparatePortfolioProject, signOutPortfolioCms } from '../lib/portfolioSupabase';
import { useInactivityTimeout } from '../hooks/useInactivityTimeout';

const AuthContext = createContext(null);

const DEMO_USER = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'waleed@demo.vault',
  user_metadata: {
    full_name: 'Waleed Ahmed Siddiqui (Demo Vault)',
  },
  isDemo: true,
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const defaultEnvTimeout = (() => {
    const raw = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_INACTIVITY_TIMEOUT_MINUTES : undefined;
    const parsed = raw ? parseInt(raw, 10) : 15;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 15;
  })();

  const [timeoutMinutes, setTimeoutMinutes] = useState(defaultEnvTimeout);

  const configured = isSupabaseConfigured();
  const isOwner = isDemoMode ? true : profile?.is_owner === true;

  const loadUserProfile = useCallback(
    async (userId) => {
      if (!configured || !supabase || !userId) {
        setProfile(null);
        return null;
      }
      try {
        const { data, error } = await supabase
          .from('user_profiles')
          .select('id, email, full_name, avatar_url, inactivity_timeout_minutes, is_owner')
          .eq('id', userId)
          .maybeSingle();

        if (error) {
          console.warn('Failed to load user profile:', error.message);
          return null;
        }
        setProfile(data || null);
        const dbTimeout = data?.inactivity_timeout_minutes;
        if (Number.isFinite(dbTimeout) && dbTimeout > 0) {
          setTimeoutMinutes(dbTimeout);
        } else {
          setTimeoutMinutes(defaultEnvTimeout);
        }
        return data || null;
      } catch (err) {
        console.warn('Failed to fetch user profile:', err);
        return null;
      }
    },
    [configured, defaultEnvTimeout]
  );

  const logout = useCallback(async () => {
    try {
      sessionStorage.removeItem('vault_recent_searches');
    } catch {}

    if (isDemoMode) {
      setUser(null);
      setProfile(null);
      setIsDemoMode(false);
      setTimeoutMinutes(defaultEnvTimeout);
      sessionStorage.removeItem('vault_demo_active');
      return;
    }

    if (configured && supabase) {
      await supabase.auth.signOut();
    }
    if (isSeparatePortfolioProject()) {
      await signOutPortfolioCms();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setTimeoutMinutes(defaultEnvTimeout);
    sessionStorage.removeItem('vault_demo_active');
  }, [configured, isDemoMode, defaultEnvTimeout]);

  // Inactivity timeout handler
  const handleInactivityLogout = useCallback(() => {
    if (user) {
      console.warn('Auto-logging out due to inactivity');
      logout();
      alert('Your vault session has been securely locked due to inactivity.');
    }
  }, [user, logout]);

  const { isWarningVisible, secondsRemaining, resetTimer } = useInactivityTimeout({
    onTimeout: handleInactivityLogout,
    timeoutMinutes,
    warningSeconds: 60,
    enabled: !!user,
  });

  // Save timeout preference per user in public.user_profiles (or session storage in Demo Mode)
  const updateTimeoutMinutes = async (mins) => {
    const parsed = Number.isFinite(mins) && mins >= 1 ? Math.floor(mins) : defaultEnvTimeout;
    setTimeoutMinutes(parsed);

    if (isDemoMode || !configured || !user || !supabase) {
      try {
        localStorage.setItem('vault_demo_timeout_minutes', parsed.toString());
      } catch {}
      return { ok: true, timeoutMinutes: parsed };
    }

    const { data, error } = await supabase
      .from('user_profiles')
      .update({ inactivity_timeout_minutes: parsed })
      .eq('id', user.id)
      .select('id, email, full_name, avatar_url, inactivity_timeout_minutes, is_owner')
      .single();

    if (error) {
      throw new Error(error.message || 'Failed to save inactivity timeout setting.');
    }
    setProfile(data);
    return { ok: true, timeoutMinutes: data.inactivity_timeout_minutes };
  };

  useEffect(() => {
    if (!configured) {
      // Check if user previously had demo session open
      const savedDemo = sessionStorage.getItem('vault_demo_active');
      if (savedDemo === 'true') {
        setUser(DEMO_USER);
        setProfile({ ...DEMO_USER, is_owner: true, inactivity_timeout_minutes: defaultEnvTimeout });
        setIsDemoMode(true);
        try {
          const savedDemoTimeout = parseInt(localStorage.getItem('vault_demo_timeout_minutes') || '', 10);
          if (Number.isFinite(savedDemoTimeout) && savedDemoTimeout > 0) {
            setTimeoutMinutes(savedDemoTimeout);
          }
        } catch {}
      }
      setLoading(false);
      return;
    }

    // Get current session from Supabase
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      setSession(session);
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        await loadUserProfile(nextUser.id);
      } else {
        setProfile(null);
      }
      setLoading(false);
    }).catch(() => {
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      const nextUser = nextSession?.user ?? null;
      setUser(nextUser);
      if (nextUser) {
        loadUserProfile(nextUser.id);
      } else {
        setProfile(null);
        setTimeoutMinutes(defaultEnvTimeout);
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, [configured, defaultEnvTimeout, loadUserProfile]);

  const login = async (email, password) => {
    if (!configured) {
      throw new Error('Supabase is not configured yet. Please configure your .env file or test using Demo Mode.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    setSession(data.session ?? null);
    setUser(data.user ?? null);
    setIsDemoMode(false);
    sessionStorage.removeItem('vault_demo_active');
    if (data.user?.id) {
      await loadUserProfile(data.user.id);
    }
    return data;
  };

  const loginWithGitHub = async () => {
    if (!configured) {
      throw new Error('Supabase is not configured yet. Please configure your .env file first.');
    }
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) throw error;
    return data;
  };

  const signupUser = async (email, password, fullName = '') => {
    if (!configured) {
      throw new Error('Supabase is not configured yet. Please configure your .env file first.');
    }
    const trimmedEmail = email.trim();
    const resolvedName = String(fullName || '').trim() || trimmedEmail.split('@')[0] || 'Vault User';
    const { data, error } = await supabase.auth.signUp({
      email: trimmedEmail,
      password,
      options: {
        data: {
          full_name: resolvedName,
        },
      },
    });
    if (error) throw error;
    return data;
  };

  const signupOwner = signupUser;

  const resetPassword = async (email) => {
    if (!configured) {
      throw new Error('Supabase is not configured yet.');
    }
    const { data, error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (error) throw error;
    return data;
  };

  const updatePassword = async (newPassword) => {
    if (isDemoMode) {
      return { message: 'Demo mode: Password updated successfully in session.' };
    }
    if (!configured) {
      throw new Error('Supabase is not configured yet.');
    }
    const { data, error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
    return data;
  };

  const enterDemoMode = () => {
    setUser(DEMO_USER);
    setProfile({ ...DEMO_USER, is_owner: true, inactivity_timeout_minutes: defaultEnvTimeout });
    setIsDemoMode(true);
    sessionStorage.setItem('vault_demo_active', 'true');
  };

  const exitDemoMode = () => {
    setUser(null);
    setProfile(null);
    setIsDemoMode(false);
    setTimeoutMinutes(defaultEnvTimeout);
    sessionStorage.removeItem('vault_demo_active');
  };

  const value = {
    user,
    session,
    profile,
    isOwner,
    loading,
    isConfigured: configured,
    isDemoMode,
    timeoutMinutes,
    updateTimeoutMinutes,
    refreshProfile: () => loadUserProfile(user?.id),
    login,
    loginWithGitHub,
    signupUser,
    signupOwner,
    logout,
    resetPassword,
    updatePassword,
    enterDemoMode,
    exitDemoMode,
    inactivityWarning: {
      isVisible: isWarningVisible,
      secondsRemaining,
      stayLoggedIn: resetTimer,
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
