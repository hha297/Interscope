import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

export interface VerifiedSupabaseUser {
  id: string;
  email: string | null;
  role: string | null;
  payload: JWTPayload;
}

/**
 * Verifies Supabase user JWTs via the project's JWKS endpoint (zero shared JWT secret needed).
 * Works cleanly with both local Supabase (`http://127.0.0.1:54521/auth/v1/.well-known/jwks.json`)
 * and hosted projects (`https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`).
 */
export function createSupabaseJwtVerifier(jwksUrl: string) {
  if (!jwksUrl) return null;
  const jwks = createRemoteJWKSet(new URL(jwksUrl));

  return async function verifyBearerToken(
    authHeader: string | undefined,
  ): Promise<VerifiedSupabaseUser | null> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return null;

    const { payload } = await jwtVerify(token, jwks);
    if (!payload.sub) return null;

    return {
      id: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : null,
      role: typeof payload.role === 'string' ? payload.role : null,
      payload,
    };
  };
}
