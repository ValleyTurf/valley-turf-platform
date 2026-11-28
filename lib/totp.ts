// Two-step sign-in helpers: time-based one-time codes (RFC 6238, the
// same 6-digit codes Google Authenticator, Authy and 1Password make),
// encrypted storage of the shared secret, and one-time recovery codes.
//
// Node-only (uses node:crypto) -- imported by login routes and server
// actions, never by proxy.ts (Edge). No third-party dependency.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;
const DIGITS = 6;

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/[\s=-]/g, "").toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of cleaned) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error("Invalid base32 secret.");

    value = (value << 5) | index;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return base32Encode(randomBytes(20));
}

export function hotp(secret: Buffer, counter: number, digits = DIGITS): string {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const hmac = createHmac("sha1", secret).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    (hmac[offset + 1] << 16) |
    (hmac[offset + 2] << 8) |
    hmac[offset + 3];

  return String(binary % 10 ** digits).padStart(digits, "0");
}

export function currentStep(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000 / STEP_SECONDS);
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Checks a typed code against the secret, allowing one 30-second step of
// clock drift either way. Returns the matched step (so the caller can
// remember it and refuse to accept the same code twice) or null.
// Steps at or below lastUsedStep are rejected: a code works once.
export function verifyTotp(
  secretBase32: string,
  rawCode: string,
  options: { nowMs?: number; lastUsedStep?: number | null } = {}
): number | null {
  const code = rawCode.replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return null;

  const secret = base32Decode(secretBase32);
  const step = currentStep(options.nowMs);
  const lastUsed = options.lastUsedStep ?? -1;

  for (const candidate of [step - 1, step, step + 1]) {
    if (candidate <= lastUsed) continue;
    if (safeEqual(hotp(secret, candidate), code)) return candidate;
  }

  return null;
}

export function otpauthUrl(email: string, secretBase32: string): string {
  const issuer = "Valley Turf Revival";
  const label = encodeURIComponent(`${issuer}:${email}`);

  return (
    `otpauth://totp/${label}?secret=${secretBase32}` +
    `&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`
  );
}

// ---- Secret storage (AES-256-GCM) ----
// The key is derived from AUTH_SESSION_SECRET, so a database leak alone
// does not expose usable secrets. (Rotating AUTH_SESSION_SECRET makes
// stored secrets unreadable: each person would need to be reset from
// Team and set up again.)
function storageKey(): Buffer {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret) throw new Error("AUTH_SESSION_SECRET is not set.");

  return createHash("sha256").update(`totp-storage:${secret}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", storageKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [iv, tag, encrypted].map((part) => part.toString("base64")).join(".");
}

export function decryptSecret(stored: string): string {
  const [ivB64, tagB64, dataB64] = stored.split(".");
  if (!ivB64 || !tagB64 || !dataB64) throw new Error("Bad stored secret.");

  const decipher = createDecipheriv(
    "aes-256-gcm",
    storageKey(),
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

// ---- Recovery codes ----
const RECOVERY_CODE_COUNT = 8;
// No 0/O/1/I/L so a code read off paper is hard to mistype.
const RECOVERY_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const codes: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const bytes = randomBytes(10);
    let raw = "";
    for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }

  return codes;
}

export function normalizeRecoveryCode(input: string): string {
  return input.replace(/[\s-]/g, "").toUpperCase();
}

export function looksLikeRecoveryCode(input: string): boolean {
  return normalizeRecoveryCode(input).length === 10 && !/^\d{6}$/.test(input.replace(/\s/g, ""));
}

export function hashRecoveryCode(input: string): string {
  return createHash("sha256")
    .update(`recovery:${normalizeRecoveryCode(input)}`)
    .digest("hex");
}

// Returns the remaining hashes if the code matched one (and so is now
// used up), or null if it matched nothing.
export function consumeRecoveryCode(
  hashes: string[],
  input: string
): string[] | null {
  const target = hashRecoveryCode(input);
  const index = hashes.findIndex((hash) => safeEqual(hash, target));
  if (index === -1) return null;

  return hashes.filter((_, i) => i !== index);
}
