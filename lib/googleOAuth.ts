// Sign in with Ryan's own Google account. Two separate connections, each
// asking only for what it needs: read-only Search Console (Reports >
// Website & Speed), and Google Drive for the weekly backup (Settings >
// Data Backup), which can only see files this app made. Needs GOOGLE_OAUTH_CLIENT_ID and
// GOOGLE_OAUTH_CLIENT_SECRET (a "Web application" OAuth client whose
// redirect URI is <site>/api/google/callback). The refresh token is
// stored encrypted in google_connections (migration 148).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { decryptSecret, encryptSecret } from "@/lib/totp";
import { SEARCH_CONSOLE_SCOPE } from "@/lib/searchConsoleAuth";

export type GooglePurpose = "search_console" | "google_drive";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

const PURPOSE: Record<GooglePurpose, { scope: string; denied: string }> = {
  search_console: {
    scope: SEARCH_CONSOLE_SCOPE,
    denied: "Search Console access wasn't granted. Connect again and leave the Search Console box checked.",
  },
  google_drive: {
    scope: DRIVE_SCOPE,
    denied: "Google Drive access wasn't granted. Connect again and leave the Google Drive box checked.",
  },
};

// The app page each connection is managed on.
export const GOOGLE_PAGE: Record<GooglePurpose, string> = {
  search_console: "/reports/website",
  google_drive: "/settings/backup",
};

export function googleOAuthConfigured(): boolean {
  return !!(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
}

export function googleRedirectUri(origin: string): string {
  return `${origin}/api/google/callback`;
}

export function googleAuthUrl(origin: string, state: string, purpose: GooglePurpose): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
    redirect_uri: googleRedirectUri(origin),
    response_type: "code",
    scope: `openid email ${PURPOSE[purpose].scope}`,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1], "base64url").toString("utf8")) as { email?: string };
    return payload.email ?? null;
  } catch {
    return null;
  }
}

export async function exchangeCodeAndSave(
  code: string,
  origin: string,
  byName: string,
  purpose: GooglePurpose
): Promise<string | null> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      redirect_uri: googleRedirectUri(origin),
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  const json = (await response.json()) as {
    refresh_token?: string;
    id_token?: string;
    scope?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok) throw new Error(json.error_description ?? json.error ?? `Google returned ${response.status}`);
  if (!json.refresh_token) throw new Error("Google didn't return a refresh token. Remove the app's access in your Google account and connect again.");
  if (!(json.scope ?? "").split(" ").includes(PURPOSE[purpose].scope)) throw new Error(PURPOSE[purpose].denied);

  const email = emailFromIdToken(json.id_token);
  const { error } = await supabaseServer.from("google_connections").upsert({
    id: purpose,
    refresh_token_encrypted: encryptSecret(json.refresh_token),
    google_email: email,
    scope: json.scope ?? null,
    connected_by_name: byName,
    connected_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Couldn't save the connection: ${error.message}`);
  return email;
}

export async function getGoogleConnection(
  purpose: GooglePurpose = "search_console"
): Promise<{ refreshToken: string; email: string | null; connectedAt: string } | null> {
  const { data, error } = await supabaseServer
    .from("google_connections")
    .select("refresh_token_encrypted, google_email, connected_at")
    .eq("id", purpose)
    .maybeSingle();
  if (error || !data) return null;
  try {
    return {
      refreshToken: decryptSecret(data.refresh_token_encrypted as string),
      email: (data.google_email as string | null) ?? null,
      connectedAt: data.connected_at as string,
    };
  } catch {
    return null;
  }
}

export async function disconnectGoogle(purpose: GooglePurpose): Promise<void> {
  const other = await getGoogleConnection(purpose === "google_drive" ? "search_console" : "google_drive");
  const connection = await getGoogleConnection(purpose);
  // Google ends the whole app's access for that account at once, so while
  // the other connection is in use only our copy is removed.
  if (connection && !other) {
    // Tell Google too, so the approval disappears from the Google account.
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(connection.refreshToken)}`, {
      method: "POST",
      cache: "no-store",
    }).catch(() => null);
  }
  await supabaseServer.from("google_connections").delete().eq("id", purpose);
}

export async function accessTokenFromRefresh(refreshToken: string): Promise<{ token: string; expiresIn: number }> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });
  const json = (await response.json()) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!response.ok || !json.access_token) {
    throw new Error(
      json.error === "invalid_grant"
        ? "RECONNECT"
        : `Google sign-in failed: ${json.error_description ?? json.error ?? response.status}`
    );
  }
  return { token: json.access_token, expiresIn: json.expires_in ?? 3600 };
}
