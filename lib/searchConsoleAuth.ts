// Google service-account sign-in for Search Console, using Node's own
// crypto (no googleapis package). Builds the signed JWT Google trades
// for an access token.
import { createSign } from "node:crypto";

export type ServiceAccountKey = {
  client_email: string;
  private_key: string;
  token_uri?: string;
};

export const SEARCH_CONSOLE_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
}

export function parseServiceAccountKey(raw: string | undefined | null): ServiceAccountKey | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccountKey>;
    if (!parsed.client_email || !parsed.private_key) return null;
    // Keys pasted into some dashboards keep "\n" as two characters.
    return { ...parsed, private_key: parsed.private_key.replace(/\\n/g, "\n") } as ServiceAccountKey;
  } catch {
    return null;
  }
}

export function buildSignedJwt(key: ServiceAccountKey, nowSeconds: number, scope = SEARCH_CONSOLE_SCOPE): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(
    JSON.stringify({
      iss: key.client_email,
      scope,
      aud: key.token_uri ?? "https://oauth2.googleapis.com/token",
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    })
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = base64url(signer.sign(key.private_key));
  return `${header}.${claims}.${signature}`;
}
