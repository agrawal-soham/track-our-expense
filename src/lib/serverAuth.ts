import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { supabaseUrl, supabaseAnonKey } from '@/lib/supabaseClient';

// Server-side identity for the personal-expenses API.
// The caller must send its own Supabase access token as `Authorization: Bearer <token>`.
// We (1) ask Supabase Auth to verify the token and learn the user id, and
// (2) build a database client that carries that same token, so Postgres row-level
// security sees auth.uid() = the verified user. A userId sent in the URL or body is
// never trusted; it may only be checked against the verified id.

export type AuthResult =
  | { ok: true; userId: string; db: SupabaseClient }
  | { ok: false; status: 401 | 403; error: string };

export interface AuthDeps {
  verifyToken: (token: string) => Promise<string | null>;
  makeClient: (token: string) => SupabaseClient;
}

export const defaultAuthDeps: AuthDeps = {
  async verifyToken(token) {
    const anon = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await anon.auth.getUser(token);
    if (error || !data?.user?.id) return null;
    return data.user.id;
  },
  makeClient(token) {
    return createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
  },
};

export function extractBearer(header: string | null): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return m ? m[1] : null;
}

export async function authenticateRequest(
  authHeader: string | null,
  claimedUserId: string | null | undefined,
  deps: AuthDeps = defaultAuthDeps
): Promise<AuthResult> {
  const token = extractBearer(authHeader);
  if (!token) return { ok: false, status: 401, error: 'Sign in required' };
  let verified: string | null = null;
  try {
    verified = await deps.verifyToken(token);
  } catch {
    verified = null;
  }
  if (!verified) return { ok: false, status: 401, error: 'Invalid or expired session' };
  if (claimedUserId && claimedUserId !== verified) {
    return { ok: false, status: 403, error: 'User mismatch' };
  }
  return { ok: true, userId: verified, db: deps.makeClient(token) };
}
