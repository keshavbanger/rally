import { api } from './client';
import type { MeResponse } from './types';

/** GET /auth/me — the authenticated user's profile, per the verified JWT.
 * Actual login/signup/logout go through Supabase directly (lib/auth/AuthProvider.tsx)
 * — FastAPI never issues its own tokens, it only verifies Supabase's. */
export function getMe(): Promise<MeResponse> {
  return api.get<MeResponse>('/auth/me');
}

export function updateMe(input: { full_name?: string; avatar_url?: string }): Promise<MeResponse> {
  return api.patch<MeResponse>('/auth/me', input);
}

export function updateSettingsProfile(input: {
  full_name?: string;
  avatar_url?: string;
}): Promise<MeResponse> {
  return api.patch<MeResponse>('/settings/profile', input);
}
