export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

// Emails to and from customers, read from Gmail (lib/gmail.ts). Admin only
// (lib/permissionRules.ts).
import { Badge, buttonClass, Card, PageHeader, PageShell } from "@/app/components/ui";
import { requireAdmin } from "@/lib/currentUser";
import { formatDateOnly } from "@/lib/format";
import { googleOAuthConfigured, listGmailMailboxes } from "@/lib/googleOAuth";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";
import { includeCustomer } from "./actions";
import Mailbox from "./Mailbox";

type PageProps = { searchParams: Promise<{ google?: string; msg?: string }> };

export default async function CustomerEmailsPage({ searchParams }: PageProps) {
  await requireAdmin();
  const [params, mailboxes, states, skips] = await Promise.all([
    searchParams,
    listGmailMailboxes(),
    supabaseServer.from("gmail_mailboxes").select("email, last_checked_at, last_error"),
    supabaseServer.from("gmail_skipped_customers").select("jobber_client_id"),
  ]);
  const ready = !states.error;
  const counts = await Promise.all(
    mailboxes.map(async (mailbox) =>
      ready ? (await supabaseServer.from("customer_emails").select("id", { count: "exact", head: true }).eq("mailbox", mailbox)).count ?? 0 : 0
    )
  );
  const skipped = await selectByIds<{ jobber_client_id: string; full_name: string | null }>(
    "customers",
    "jobber_client_id, full_name",
    "jobber_client_id",
    (skips.data ?? []).map((s) => s.jobber_client_id as string)
  );
  const connect = (label: string, variant: "primary" | "secondary") => (
    <a href="/api/google/connect?for=gmail" className={buttonClass(variant)}>
      {label}
    </a>
  );

  return (
    <PageShell maxWidth="max-w-3xl">
      <PageHeader kicker="Settings" title="Customer Emails" />

      {params.google === "error" && (
        <p className="rounded-xl bg-[#faf4e3] px-4 py-3 text-sm font-semibold text-[#9c7a20]">Couldn&apos;t connect: {params.msg ?? "unknown error"}</p>
      )}

      {!ready ? (
        <Card>
          <p className="text-center text-sm font-semibold">Run migration 167 in Supabase first.</p>
        </Card>
      ) : !googleOAuthConfigured() ? (
        <Card>
          <p className="text-center text-sm font-semibold">Google sign-in isn&apos;t set up in Vercel.</p>
        </Card>
      ) : (
        <>
          {mailboxes.map((mailbox, i) => {
            const state = states.data?.find((s) => s.email === mailbox);
            return (
              <Card
                key={mailbox}
                title={mailbox}
                actions={state?.last_error ? <Badge tone="bad">Not working</Badge> : state ? <Badge tone="good">Checked every 10 minutes</Badge> : undefined}
              >
                {state && (
                  <p className="mb-4 text-sm">
                    {counts[i].toLocaleString("en-US")} emails saved
                    {state.last_checked_at ? `, last checked ${formatDateOnly(state.last_checked_at as string)}` : ""}.
                  </p>
                )}
                {state?.last_error && <p className="mb-4 text-sm font-semibold text-red-700">{state.last_error as string}</p>}
                <Mailbox mailbox={mailbox} started={Boolean(state)} />
                <form action="/api/google/disconnect?for=gmail" method="post" className="mt-4">
                  <input type="hidden" name="mailbox" value={mailbox} />
                  <button className="text-xs font-semibold text-[#6b705c] underline hover:text-[#174734]">Disconnect</button>
                </form>
              </Card>
            );
          })}

          <div className="text-center">{connect(mailboxes.length ? "Connect another Gmail" : "Connect Gmail", mailboxes.length ? "secondary" : "primary")}</div>

          {skipped.rows.length > 0 && (
            <Card title="Left out">
              <ul className="space-y-2">
                {skipped.rows.map((c) => (
                  <li key={c.jobber_client_id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold">{c.full_name ?? "Unnamed customer"}</span>
                    <form action={includeCustomer.bind(null, c.jobber_client_id)}>
                      <button className={buttonClass("ghost", "sm")}>Include</button>
                    </form>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}
    </PageShell>
  );
}
