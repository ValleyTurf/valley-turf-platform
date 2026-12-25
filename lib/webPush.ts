// Web Push (RFC 8030) delivery for the home-screen app badge + a visible
// notification, so Ryan and Brittanie can see "new customer message" on
// their phone the same way a native messaging app shows a red dot --
// Ryan, 2026-10-25: "Would like our mobile app show on my home screen
// with a red dot like you see when there are other apps with new
// messages."
//
// Platform behavior differs (see public/sw.js's push handler and MDN's
// Badging API docs), and this file doesn't need to know which: it
// always shows a notification AND calls setAppBadge from the service
// worker, and lets each platform take what it supports.
//   - iOS/iPadOS 16.4+: badges an installed home-screen app, but every
//     push MUST also show a visible notification -- a push that only
//     touched the badge would be silently dropped.
//   - Android Chrome: ignores navigator.setAppBadge entirely and
//     instead auto-badges the installed app icon based on whatever
//     notifications are still in its tray.
//   - Desktop Chrome/Edge (installed PWA): honors setAppBadge directly.
//
// VAPID keys identify this app to the push services (Apple/Google/
// Mozilla's servers) without needing a full auth backend of our own.
// Generated once with `node -e "console.log(require('web-push')
// .generateVAPIDKeys())"` -- see the chat where this file was added for
// the actual values and which Vercel env vars to put them in.
// NEXT_PUBLIC_VAPID_PUBLIC_KEY is that same public key, also exposed to
// the client bundle so the browser can call pushManager.subscribe()
// with it (see app/(platform)/account/NotificationsSection.tsx).
import { paymentPushContent } from "@/lib/paymentPushFormat";
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";
import { shouldReceivePush, type PushKind } from "@/lib/pushKinds";

type WebPush = typeof import("web-push");
let configured: WebPush | null = null;

// The library loads on the first send, not with every page that can reach
// this file (all of them, through the layout).
async function getWebPush(): Promise<WebPush | null> {
  if (configured) return configured;

  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject =
    process.env.VAPID_SUBJECT || "mailto:valleyturfrevival@gmail.com";

  if (!publicKey || !privateKey) {
    return null;
  }

  const loaded = await import("web-push");
  const webpush = (loaded as unknown as { default?: WebPush }).default ?? loaded;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = webpush;
  return webpush;
}

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  badgeCount: number;
};

type SubscriptionRow = {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

// Sends one kind of notification (lib/pushKinds.ts) to every subscribed
// device whose owner is allowed that kind by role and hasn't turned it
// off on their Account page (migration 108). The Messages inbox isn't
// per-user, so every recipient sees the same shared team-inbox badge
// count. A dead subscription (the push service returns 404/410 --
// uninstalled, permission revoked, device factory-reset, etc.) is
// deleted right here rather than left to fail silently forever.
//
// Never throws: every caller is in the middle of something more
// important (logging a customer's text, recording a payment), and a
// push problem must not be able to break that.
export async function sendPush(kind: PushKind, payload: PushPayload): Promise<void> {
  try {
    await sendPushUnsafe(kind, payload);
  } catch (error) {
    console.error(`Push (${kind}) failed:`, error);
  }
}

async function sendPushUnsafe(kind: PushKind, payload: PushPayload): Promise<void> {
  const webpush = await getWebPush();
  if (!webpush) {
    // Not set up yet (VAPID env vars not added in Vercel) -- quietly
    // no-op, same "optional until configured" pattern lib/notifications.ts
    // uses for Resend/Twilio before those env vars exist.
    return;
  }

  const { data, error } = await supabaseServer
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth");

  if (error) {
    console.error("Failed to load push subscriptions:", error.message);
    return;
  }

  const allSubscriptions = (data ?? []) as SubscriptionRow[];

  if (allSubscriptions.length === 0) return;

  const userIds = Array.from(new Set(allSubscriptions.map((sub) => sub.user_id)));

  const [usersResult, preferencesResult] = await Promise.all([
    // Turned-off logins stop getting notifications too.
    supabaseServer.from("users").select("id, role").eq("active", true).in("id", userIds),
    supabaseServer
      .from("user_push_preferences")
      .select("user_id, disabled_kinds")
      .in("user_id", userIds),
  ]);

  if (usersResult.error) {
    // Without roles there's no way to tell who may see a money-related
    // push, so nobody gets this one rather than everybody.
    console.error("Failed to load push recipients' roles:", usersResult.error.message);
    return;
  }

  // A preferences lookup that fails (e.g. migration 108 not run yet)
  // just means nobody has turned anything off.
  if (preferencesResult.error) {
    console.error("Failed to load push preferences:", preferencesResult.error.message);
  }

  const roleByUserId = new Map(
    (usersResult.data ?? []).map((user) => [user.id as string, user.role as string])
  );
  const disabledByUserId = new Map(
    (preferencesResult.data ?? []).map((row) => [
      row.user_id as string,
      (row.disabled_kinds as string[] | null) ?? [],
    ])
  );

  const subscriptions = allSubscriptions.filter((sub) =>
    shouldReceivePush(kind, roleByUserId.get(sub.user_id), disabledByUserId.get(sub.user_id))
  );

  if (subscriptions.length === 0) return;

  const body = JSON.stringify(payload);

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          body
        );
      } catch (err) {
        const statusCode = (err as { statusCode?: number } | null)
          ?.statusCode;

        if (statusCode === 404 || statusCode === 410) {
          await supabaseServer
            .from("push_subscriptions")
            .delete()
            .eq("id", sub.id);
          return;
        }

        console.error("Push send failed:", sub.endpoint, err);
      }
    })
  );
}

// Account > Notifications "Send me a test": every device the server has
// for this user, no role or preference filtering. Dead subscriptions
// are removed the same way sendPush removes them.
export async function sendTestPushToUser(
  userId: string,
  sample: "basic" | "payment" = "basic"
): Promise<{ devices: number; delivered: number; removed: number; error: string | null }> {
  const webpush = await getWebPush();
  if (!webpush) {
    return { devices: 0, delivered: 0, removed: 0, error: "Push isn't set up on the server (VAPID keys)." };
  }

  const { data, error } = await supabaseServer
    .from("push_subscriptions")
    .select("id, user_id, endpoint, p256dh, auth")
    .eq("user_id", userId);

  if (error) return { devices: 0, delivered: 0, removed: 0, error: error.message };

  const subs = (data ?? []) as SubscriptionRow[];
  let delivered = 0;
  let removed = 0;
  // "payment" shows exactly what a real payment alert looks like, with
  // made-up numbers.
  const content =
    sample === "payment"
      ? paymentPushContent({
          customerName: "Sample Customer",
          amount: 287.5,
          tipAmount: 37.5,
          viaAutopay: false,
          invoiceNumber: "INV-SAMPLE",
        })
      : { title: "Test notification", body: "Notifications are working on this device." };
  const body = JSON.stringify({
    ...content,
    url: "/account",
    badgeCount: 0,
  } satisfies PushPayload);

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, body);
        delivered += 1;
      } catch (err) {
        const statusCode = (err as { statusCode?: number } | null)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await supabaseServer.from("push_subscriptions").delete().eq("id", sub.id);
          removed += 1;
          return;
        }
        console.error("Test push failed:", sub.endpoint, err);
      }
    })
  );

  return { devices: subs.length, delivered, removed, error: null };
}
