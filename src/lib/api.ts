import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { CorisConfig } from "../types/coris";

let supabaseClient: SupabaseClient | null = null;
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function initSupabaseFromConfig(config: CorisConfig): SupabaseClient | null {
  if (config.supabaseConfigured && config.supabaseUrl && config.supabaseAnonKey) {
    if (!supabaseClient) {
      supabaseClient = createClient(config.supabaseUrl, config.supabaseAnonKey);
    }
    return supabaseClient;
  }
  return null;
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabaseClient;
}

export async function corisRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((options.headers as Record<string, string>) || {}),
  };

  if (inMemoryToken) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  } else if (supabaseClient) {
    const { data } = await supabaseClient.auth.getSession();
    if (data?.session?.access_token) {
      headers.Authorization = `Bearer ${data.session.access_token}`;
    }
  }

  const res = await fetch(`/api/coris${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Erreur serveur (${res.status})`);
  }
  return payload as T;
}
