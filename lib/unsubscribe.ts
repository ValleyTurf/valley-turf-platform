// The link at the bottom of campaign emails. Signed with the app's own
// secret, so nobody can unsubscribe someone else by guessing.
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { supabaseServer } from "@/lib/supabase-server";

function sign(payload: string): string {
  const secret = process.env.AUTH_SESSION_SECRET;
  if (!secret) throw new Error("AUTH_SESSION_SECRET is not set.");
  return createHmac("sha256", secret).update(`unsubscribe:${payload}`).digest("base64url");
}

export function unsubscribeToken(clientId: string): string {
  const payload = Buffer.from(clientId).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readUnsubscribeToken(token: string): string | null {
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  return Buffer.from(payload, "base64url").toString("utf8");
}

// Offers and news only. Reminders, invoices and receipts still go out.
export async function stopPromotions(token: string): Promise<boolean> {
  const clientId = readUnsubscribeToken(token);
  if (!clientId) return false;
  const { error } = await supabaseServer.from("customers").update({ promotions_enabled: false }).eq("jobber_client_id", clientId);
  if (error) console.error("Unsubscribe failed:", error.message);
  return !error;
}
