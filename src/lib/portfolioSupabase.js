import { createClient } from '@supabase/supabase-js';
import { supabase as vaultSupabase } from './supabase.js';

export const DEV_PORTFOLIO_SUPABASE_HOST = 'sblxkfjocxzmdyvqonej.supabase.co';
export const PORTFOLIO_CMS_STORAGE_KEY = 'waleed_portfolio_cms_auth_token';

function readEnv(key) {
  if (typeof import.meta !== 'undefined' && import.meta.env && key in import.meta.env) {
    return String(import.meta.env[key] || '').trim();
  }
  if (typeof process !== 'undefined' && process.env && key in process.env) {
    return String(process.env[key] || '').trim();
  }
  return '';
}

function normalizeOrigin(rawUrl) {
  try {
    return new URL(rawUrl).origin.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Reject placeholder values, sb_secret_* keys, or JWTs carrying role = 'service_role'
 * so privileged credentials can never be used by browser CMS clients.
 */
export function isSafePublicAnonKey(rawKey) {
  const key = String(rawKey || '').trim();
  if (!key) return false;
  if (key.includes('your-supabase-anon-key') || key.includes('your-dev-portfolio')) return false;
  if (key.startsWith('sb_secret_') || key.includes('service_role')) return false;

  const parts = key.split('.');
  if (parts.length === 3) {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const jsonStr =
        typeof atob === 'function'
          ? atob(padded)
          : Buffer.from(padded, 'base64').toString('utf8');
      const claims = JSON.parse(jsonStr);
      if (claims?.role === 'service_role') {
        return false;
      }
    } catch {
      // Non-JSON payload handled as opaque token
    }
  }
  return true;
}

/**
 * Resolve Portfolio CMS Supabase configuration from environment variables.
 * - Requires explicit VITE_PORTFOLIO_SUPABASE_URL / VITE_PORTFOLIO_SUPABASE_ANON_KEY when
 *   Vault is connected to production; falls back to Vault env only if Vault itself points to DEV.
 * - Fails closed if the resolved target host is not sblxkfjocxzmdyvqonej.supabase.co.
 */
export function resolvePortfolioSupabaseConfig(envOverride = null) {
  const get = (k) => (envOverride ? String(envOverride[k] || '').trim() : readEnv(k));

  const vaultUrl = get('VITE_SUPABASE_URL');
  const vaultKey = get('VITE_SUPABASE_ANON_KEY');
  const explicitUrl = get('VITE_PORTFOLIO_SUPABASE_URL');
  const explicitKey = get('VITE_PORTFOLIO_SUPABASE_ANON_KEY');

  const hasExplicit = !!(explicitUrl || explicitKey);
  const url = hasExplicit ? explicitUrl : vaultUrl;
  const anonKey = hasExplicit ? explicitKey : vaultKey;

  if (!url || !anonKey) {
    return {
      configured: false,
      isSeparateProject: false,
      url: '',
      anonKey: '',
      reason: 'Portfolio CMS Supabase credentials are not configured.',
    };
  }

  if (url.includes('your-project-id') || !isSafePublicAnonKey(anonKey)) {
    return {
      configured: false,
      isSeparateProject: false,
      url: '',
      anonKey: '',
      reason: 'Portfolio CMS Supabase configuration is invalid or unsafe for browser use.',
    };
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return {
      configured: false,
      isSeparateProject: false,
      url: '',
      anonKey: '',
      reason: 'Invalid Portfolio CMS Supabase URL.',
    };
  }

  if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== DEV_PORTFOLIO_SUPABASE_HOST) {
    return {
      configured: false,
      isSeparateProject: false,
      url: '',
      anonKey: '',
      reason: `Security isolation: Portfolio CMS client may connect only to ${DEV_PORTFOLIO_SUPABASE_HOST}.`,
    };
  }

  const sameOriginAsVault = !!vaultUrl && normalizeOrigin(url) === normalizeOrigin(vaultUrl);
  return {
    configured: true,
    isSeparateProject: !sameOriginAsVault,
    url: parsed.origin,
    anonKey,
    reason: null,
  };
}

const resolvedConfig = resolvePortfolioSupabaseConfig();

export const portfolioSupabaseConfig = Object.freeze({
  configured: resolvedConfig.configured,
  isSeparateProject: resolvedConfig.isSeparateProject,
  url: resolvedConfig.url,
  reason: resolvedConfig.reason,
});

export const portfolioSupabase = !resolvedConfig.configured
  ? null
  : !resolvedConfig.isSeparateProject && vaultSupabase
  ? vaultSupabase
  : createClient(resolvedConfig.url, resolvedConfig.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: PORTFOLIO_CMS_STORAGE_KEY,
      },
    });

export const isPortfolioSupabaseConfigured = () =>
  Boolean(resolvedConfig.configured && portfolioSupabase);

export const isSeparatePortfolioProject = () =>
  Boolean(resolvedConfig.configured && resolvedConfig.isSeparateProject);

export async function getPortfolioCmsOwnerState(client = portfolioSupabase) {
  if (!client) return { user: null, profile: null, isOwner: false };
  const { data: sessionData } = await client.auth.getSession();
  const cmsUser = sessionData?.session?.user ?? null;
  if (!cmsUser?.id) {
    return { user: null, profile: null, isOwner: false };
  }
  const { data: profile, error } = await client
    .from('user_profiles')
    .select('id, email, full_name, is_owner')
    .eq('id', cmsUser.id)
    .maybeSingle();

  if (error || !profile || profile.is_owner !== true) {
    return { user: cmsUser, profile: profile || null, isOwner: false };
  }
  return { user: cmsUser, profile, isOwner: true };
}

export async function signInPortfolioCmsOwner(email, password, client = portfolioSupabase) {
  if (!client) {
    throw new Error(resolvedConfig.reason || 'Portfolio CMS client is not configured.');
  }
  const trimmedEmail = String(email || '').trim();
  if (!trimmedEmail || !password) {
    throw new Error('Email and DEV CMS password are required.');
  }
  const { data, error } = await client.auth.signInWithPassword({
    email: trimmedEmail,
    password,
  });
  if (error) throw error;

  const userId = data?.user?.id;
  const { data: profile, error: profErr } = await client
    .from('user_profiles')
    .select('id, email, full_name, is_owner')
    .eq('id', userId)
    .maybeSingle();

  if (profErr || profile?.is_owner !== true) {
    await client.auth.signOut().catch(() => {});
    throw new Error('Access Denied: Only the designated DEV vault owner can manage Portfolio CMS.');
  }
  return { user: data.user, profile };
}

export async function signOutPortfolioCms(client = portfolioSupabase) {
  if (!client) return;
  await client.auth.signOut().catch(() => {});
}
