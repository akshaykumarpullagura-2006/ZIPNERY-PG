import { createClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configError = !url || !anonKey
  ? 'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to .env.local.'
  : null;

/**
 * Maps a route path to an isolated localStorage key so Owner/Manager, Resident,
 * Chef, and Super Admin can stay logged in simultaneously in different tabs on the same port.
 */
export function getPortalStorageKey(pathname: string): string {
  const p = pathname.toLowerCase();
  if (
    p === '/resident' ||
    p.startsWith('/resident/') ||
    p.startsWith('/tenant/') ||
    p.includes('/tentant/') ||
    p.includes('/tenant/')
  ) {
    return 'sb-zipnary-resident-auth';
  }
  if (p === '/chef' || p.startsWith('/chef/') || p.endsWith('/chef') || p.includes('/chef/')) {
    return 'sb-zipnary-chef-auth';
  }
  if (
    p === '/superadmin' ||
    p.startsWith('/superadmin/') ||
    p === '/platformadmin' ||
    p.startsWith('/platformadmin/') ||
    p === '/platform' ||
    p.startsWith('/platform/')
  ) {
    return 'sb-zipnary-superadmin-auth';
  }
  return 'sb-zipnary-admin-auth';
}

const storageKey =
  typeof window !== 'undefined' ? getPortalStorageKey(window.location.pathname) : 'sb-zipnary-admin-auth';

// Public anon key only. Authorization is enforced by RLS and security-definer RPCs.
export const supabase = createClient<Database>(url || '', anonKey || 'missing', {
  auth: {
    storageKey,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
