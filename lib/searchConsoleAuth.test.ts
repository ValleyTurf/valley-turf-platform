import { describe, expect, it } from "vitest";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { buildSignedJwt, parseServiceAccountKey } from "./searchConsoleAuth";

describe("searchConsoleAuth", () => {
  it("parses a key and signs a verifiable JWT", () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const raw = JSON.stringify({ client_email: "x@y.iam.gserviceaccount.com", private_key: pem.replace(/\n/g, "\\n") });
    const key = parseServiceAccountKey(raw);
    expect(key?.client_email).toBe("x@y.iam.gserviceaccount.com");
    const jwt = buildSignedJwt(key!, 1700000000);
    const [h, c, sig] = jwt.split(".");
    const claims = JSON.parse(Buffer.from(c.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    expect(claims.exp - claims.iat).toBe(3600);
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${h}.${c}`);
    expect(verifier.verify(publicKey, Buffer.from(sig.replace(/-/g, "+").replace(/_/g, "/"), "base64"))).toBe(true);
  });
  it("rejects bad keys", () => {
    expect(parseServiceAccountKey("not json")).toBe(null);
    expect(parseServiceAccountKey(JSON.stringify({ client_email: "a" }))).toBe(null);
    expect(parseServiceAccountKey(undefined)).toBe(null);
  });
});
