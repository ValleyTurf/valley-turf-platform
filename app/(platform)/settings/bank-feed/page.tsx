export const dynamic = "force-dynamic";
export const revalidate = 0;

// Settings page for the native bank feed (Plaid) -- Phase 2 of the
// QuickBooks replacement. Mirrors settings/jobber/page.tsx's shell and
// inline-style slate convention (this page is a direct sibling of it
// within Settings) rather than the newer Tailwind gold/green palette
// used on Expenses/Revenue/Materials.
import Link from "@/app/components/Link";
import { supabaseServer } from "@/lib/supabase-server";
import ConnectBankButton from "./ConnectBankButton";
import SyncButton from "./SyncButton";
import ReconnectBankButton from "./ReconnectBankButton";
import { updateTrackedAccounts } from "./actions";
import { listRules } from "@/lib/expenseRules";
import { deleteCategoryRule } from "../../expenses/actions";
import {
  expenseCategoryLabel,
  ledgerTypeLabel,
} from "../../expenses/constants";
import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";

type BankConnection = {
  id: string;
  institution_name: string | null;
  status: string;
  cursor: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  created_at: string;
};

type BankAccount = {
  id: string;
  bank_connection_id: string;
  name: string | null;
  mask: string | null;
  subtype: string | null;
  include_in_expense_sync: boolean;
};

type AuditLogRow = {
  id: string;
  entity_label: string | null;
  changes: Record<string, unknown> | null;
  created_at: string;
};

function formatDate(value: string | null) {
  if (!value) {
    return "Never";
  }

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function statusColor(status: string) {
  switch (status) {
    case "active":
      return { background: "#dcfce7", color: "#166534" };
    case "error":
      return { background: "#fee2e2", color: "#991b1b" };
    case "disconnected":
      return { background: "#f3f4f6", color: "#4b5563" };
    default:
      return { background: "#f3f4f6", color: "#4b5563" };
  }
}

// audit_log.changes is free-form JSON written by many code paths over
// time (Ryan, 2026-11-11: this page started crashing server-side with
// every query succeeding, i.e. a render-time throw on a row's shape).
// Everything read out of it below goes through these so a row with an
// unexpected shape (non-array connections, an object where a string
// was expected, a null entry) degrades to blank instead of taking the
// whole page down.
function safeText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

// The actual cause of this page's crash (found 2026-11-15): since
// lib/auditLog.ts's "create" rows started storing every field as
// {before: null, after: value} (commit 9511341, the Audit Log fix), a
// sync written after that has changes.connections = {before, after:
// [...]} -- an object, where this page called .reduce() on what used to
// be the array itself. Rows written before that change still hold the
// bare value, so this reads either shape.
function unwrapAuditValue(value: unknown): unknown {
  if (
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "after" in value &&
    "before" in value
  ) {
    return (value as { after: unknown }).after;
  }

  return value;
}

function safeCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export default async function BankFeedSettingsPage() {
  const [connectionsResult, auditResult] = await Promise.all([
    supabaseServer
      .from("bank_connections")
      .select(
        "id, institution_name, status, cursor, last_synced_at, last_error, created_at"
      )
      .order("created_at", { ascending: false }),

    supabaseServer
      .from("audit_log")
      .select("id, entity_label, changes, created_at")
      .eq("entity_type", "bank_feed_sync")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const connections = (connectionsResult.data as BankConnection[] | null) ?? [];
  const activeConnections = connections.filter((c) => c.status !== "disconnected");

  const connectionIds = activeConnections.map((c) => c.id);
  const accountsResult = connectionIds.length
    ? await supabaseServer
        .from("bank_accounts")
        .select("id, bank_connection_id, name, mask, subtype, include_in_expense_sync")
        .in("bank_connection_id", connectionIds)
        .order("name", { ascending: true })
    : { data: [] as BankAccount[] };

  const accounts = (accountsResult.data as BankAccount[] | null) ?? [];
  const categoryRules = await listRules();
  const recentActivity = (auditResult.data as AuditLogRow[] | null) ?? [];

  const hasActiveConnection = activeConnections.some((c) => c.status === "active");
  const hasErrorConnection = activeConnections.some((c) => c.status === "error");

  const headerBadge = !activeConnections.length
    ? { label: "○ Not Connected", background: "#f3f4f6", color: "#4b5563" }
    : hasErrorConnection
      ? { label: "● Reconnect Needed", background: "#fee2e2", color: "#991b1b" }
      : hasActiveConnection
        ? { label: "● Bank Feed Connected", background: "#dcfce7", color: "#166534" }
        : { label: "○ Not Connected", background: "#f3f4f6", color: "#4b5563" };

  return (
    <main
      className="px-4 py-6 sm:p-8"
      style={{ minHeight: "100vh", background: "#faf9f4" }}
    >
      <div style={{ maxWidth: "1400px", margin: "0 auto" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: "24px",
            marginBottom: "32px",
          }}
        >
          <div>
            <Link
              href="/settings"
              style={{
                color: "#6b705c",
                textDecoration: "none",
                fontSize: "14px",
                fontWeight: 600,
              }}
            >
              ← Settings
            </Link>

            <h1 style={{ margin: "12px 0 6px", fontSize: "32px", color: "#174734" }}>
              Bank Feed
            </h1>

            <p style={{ margin: 0, color: "#6b705c", fontSize: "16px" }}>
              Connect a bank account to pull in expenses automatically,
              starting 10/1/2026 forward. Everything before that date came
              from the QuickBooks import.
            </p>
          </div>

          <div
            style={{
              padding: "10px 14px",
              borderRadius: "999px",
              background: headerBadge.background,
              color: headerBadge.color,
              fontWeight: 700,
              fontSize: "14px",
            }}
          >
            {headerBadge.label}
          </div>
        </div>

        {activeConnections.length === 0 ? (
          <section
            style={{
              background: "#ffffff",
              border: "1px solid #ece8dc",
              borderRadius: "16px",
              padding: "32px",
              marginBottom: "32px",
              textAlign: "center",
            }}
          >
            <h2 style={{ margin: "0 0 10px", color: "#174734", fontSize: "20px" }}>
              No bank account connected yet
            </h2>

            <p style={{ margin: "0 0 20px", color: "#6b705c", fontSize: "14px" }}>
              Connecting lets expenses post automatically instead of being
              typed in by hand. Transactions only start importing from
              10/1/2026 forward.
            </p>

            <ConnectBankButton />
          </section>
        ) : (
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: "18px",
              marginBottom: "32px",
            }}
          >
            {activeConnections.map((connection) => {
              const badge = statusColor(connection.status);
              const connectionAccounts = accounts.filter(
                (a) => a.bank_connection_id === connection.id
              );

              return (
                <div
                  key={connection.id}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #ece8dc",
                    borderRadius: "16px",
                    padding: "22px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "8px",
                      marginBottom: "16px",
                    }}
                  >
                    <h3 style={{ margin: 0, color: "#174734", fontSize: "17px" }}>
                      {connection.institution_name ?? "Connected account"}
                    </h3>

                    <span
                      style={{
                        ...badge,
                        padding: "4px 8px",
                        borderRadius: "999px",
                        fontSize: "10px",
                        fontWeight: 700,
                        textTransform: "capitalize",
                      }}
                    >
                      {connection.status}
                    </span>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gap: "4px",
                      color: "#5b5f4f",
                      fontSize: "12px",
                      marginBottom: "6px",
                    }}
                  >
                    {connectionAccounts.map((account) => (
                      <div key={account.id}>
                        {account.name ?? "Account"}
                        {account.mask ? ` ···${account.mask}` : ""}
                        {account.subtype ? ` · ${account.subtype}` : ""}
                        {account.include_in_expense_sync ? (
                          <span
                            style={{
                              marginLeft: "6px",
                              color: "#166534",
                              fontWeight: 700,
                            }}
                          >
                            · tracked
                          </span>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gap: "4px",
                      color: "#5b5f4f",
                      fontSize: "12px",
                      marginBottom: "12px",
                    }}
                  >
                    <div>
                      <strong>Last synced:</strong> {formatDate(connection.last_synced_at)}
                    </div>
                  </div>

                  {connection.last_error ? (
                    <div
                      style={{
                        marginTop: "4px",
                        marginBottom: "12px",
                        padding: "12px",
                        background: "#fef2f2",
                        borderRadius: "10px",
                        color: "#991b1b",
                        fontSize: "13px",
                      }}
                    >
                      {connection.last_error}
                    </div>
                  ) : null}

                  {connection.status === "error" ? (
                    <ReconnectBankButton connectionId={connection.id} />
                  ) : null}

                  <SyncButton disabled={connection.status !== "active"} />
                </div>
              );
            })}
          </section>
        )}

        <section
          style={{
            background: "#ffffff",
            border: "1px solid #ece8dc",
            borderRadius: "16px",
            padding: "18px 22px",
            marginBottom: "32px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "16px",
            flexWrap: "wrap",
          }}
        >
          <div>
            <h2 style={{ margin: "0 0 4px", color: "#174734", fontSize: "16px" }}>
              Looking for account balances?
            </h2>
            <p style={{ margin: 0, color: "#6b705c", fontSize: "13px" }}>
              Bank Balance vs. In-App Balance, starting balances, and the
              per-account review queue moved to their own report.
            </p>
          </div>

          <Link
            href="/reconciliation"
            style={{
              border: "1px solid #174734",
              background: "#174734",
              color: "#ffffff",
              padding: "10px 16px",
              borderRadius: "10px",
              fontWeight: 700,
              fontSize: "13px",
              textDecoration: "none",
              whiteSpace: "nowrap",
            }}
          >
            Go to Reconciliation →
          </Link>
        </section>

        {accounts.length > 0 ? (
          <section
            style={{
              background: "#ffffff",
              border: "1px solid #ece8dc",
              borderRadius: "16px",
              padding: "22px",
              marginBottom: "32px",
            }}
          >
            <h2 style={{ margin: "0 0 10px", color: "#174734", fontSize: "20px" }}>
              Tracked Accounts
            </h2>

            <p style={{ margin: "0 0 18px", color: "#6b705c", fontSize: "14px" }}>
              Some institutions grant Plaid access to every account on
              file with no way to pick just a few -- that doesn&apos;t mean
              they all belong in the business ledger. Only accounts
              checked here feed <code>/expenses</code> on the next sync;
              everything else is ignored even though Plaid can see it.
            </p>

            <form action={updateTrackedAccounts}>
              <div style={{ display: "grid", gap: "2px" }}>
                {accounts.map((account) => (
                  <label
                    key={account.id}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "10px 8px",
                      borderBottom: "1px solid #f5f4ef",
                      fontSize: "14px",
                      color: "#174734",
                      cursor: "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      name={`include_${account.id}`}
                      defaultChecked={account.include_in_expense_sync}
                    />
                    <span>
                      {account.name ?? "Account"}
                      {account.mask ? ` ···${account.mask}` : ""}
                      {account.subtype ? (
                        <span style={{ color: "#6b705c" }}> · {account.subtype}</span>
                      ) : null}
                    </span>
                  </label>
                ))}
              </div>

              <button
                type="submit"
                style={{
                  marginTop: "18px",
                  border: "1px solid #174734",
                  background: "#174734",
                  color: "#ffffff",
                  padding: "10px 18px",
                  borderRadius: "10px",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Save Tracked Accounts
              </button>
            </form>
          </section>
        ) : null}

        <section
          style={{
            background: "#ffffff",
            border: "1px solid #ece8dc",
            borderRadius: "16px",
            padding: "22px",
            marginBottom: "32px",
          }}
        >
          <h2 style={{ margin: "0 0 10px", color: "#174734", fontSize: "20px" }}>
            Category Rules
          </h2>

          <p style={{ margin: "0 0 18px", color: "#6b705c", fontSize: "14px" }}>
            Each sync categorizes matching transactions for you. To add one,
            open any expense, set it the way you want, and check
            &quot;Remember this for future bank transactions&quot; before
            saving.
          </p>

          {categoryRules.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", color: "#6b705c" }}>
              No rules yet.
            </div>
          ) : (
            <div style={{ display: "grid", gap: "10px" }}>
              {categoryRules.map((rule) => (
                <div
                  key={rule.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "16px",
                    flexWrap: "wrap",
                    padding: "14px",
                    border: "1px solid #ece8dc",
                    borderRadius: "10px",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: "#174734" }}>
                      Name contains &quot;{rule.matchText}&quot;
                      {rule.direction === "money_out"
                        ? " (money out)"
                        : rule.direction === "money_in"
                          ? " (money in)"
                          : ""}
                    </div>
                    <div style={{ color: "#6b705c", fontSize: "13px", marginTop: "3px" }}>
                      {rule.ledgerType
                        ? `Journal entry: ${ledgerTypeLabel(rule.ledgerType)}`
                        : `Category: ${expenseCategoryLabel(rule.category ?? "other")}`}
                      {rule.jobCostingTreatment === "one_time" ? " · Job costing: one-time" : ""}
                      {" · "}
                      Used {rule.timesApplied} time{rule.timesApplied === 1 ? "" : "s"}
                      {rule.lastAppliedAt ? `, last ${formatDate(rule.lastAppliedAt)}` : ""}
                    </div>
                  </div>

                  <form action={deleteCategoryRule.bind(null, rule.id)}>
                    <ConfirmSubmitButton
                      confirmMessage={`Remove the rule for "${rule.matchText}"? Transactions it already categorized stay as they are.`}
                      className="rounded-lg border border-red-300 px-3 py-1.5 text-xs font-bold text-red-700"
                    >
                      Remove
                    </ConfirmSubmitButton>
                  </form>
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          style={{
            background: "#ffffff",
            border: "1px solid #ece8dc",
            borderRadius: "16px",
            padding: "22px",
          }}
        >
          <h2 style={{ margin: "0 0 18px", color: "#174734", fontSize: "20px" }}>
            Recent Sync Activity
          </h2>

          {recentActivity.length === 0 ? (
            <div style={{ padding: "32px", textAlign: "center", color: "#6b705c" }}>
              No syncs run yet.
            </div>
          ) : (
            <div style={{ display: "grid", gap: "10px" }}>
              {recentActivity.map((entry) => {
                const rawChanges = entry.changes;
                const changes = (
                  rawChanges && typeof rawChanges === "object" && !Array.isArray(rawChanges)
                    ? rawChanges
                    : {}
                ) as {
                  rowsImported?: unknown;
                  _note?: unknown;
                  connections?: unknown;
                };

                const rowsImported = unwrapAuditValue(changes.rowsImported);
                const rawConnections = unwrapAuditValue(changes.connections);

                const connections = (
                  Array.isArray(rawConnections) ? rawConnections : []
                ).filter(
                  (c): c is Record<string, unknown> => !!c && typeof c === "object"
                );
                const totalSkippedCutoff = connections.reduce(
                  (sum, c) => sum + safeCount(c.skippedBeforeCutoff),
                  0
                );
                const totalSkippedZeroAmount = connections.reduce(
                  (sum, c) => sum + safeCount(c.skippedZeroAmount),
                  0
                );
                const totalSkippedNotTracked = connections.reduce(
                  (sum, c) => sum + safeCount(c.skippedAccountNotTracked),
                  0
                );
                const totalDeposits = connections.reduce(
                  (sum, c) => sum + safeCount(c.depositsImported),
                  0
                );
                const connectionErrors = connections.filter((c) => safeText(c.error));
                const balanceErrors = connections.filter((c) => safeText(c.balanceError));
                const noteText = safeText(unwrapAuditValue(changes._note));

                return (
                  <div
                    key={entry.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "16px",
                      padding: "14px",
                      border: "1px solid #ece8dc",
                      borderRadius: "10px",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: "#174734" }}>
                        {typeof rowsImported === "number"
                          ? `${rowsImported} expense${rowsImported === 1 ? "" : "s"} imported`
                          : "Sync completed"}
                      </div>

                      <div style={{ color: "#6b705c", fontSize: "13px", marginTop: "3px" }}>
                        {formatDate(entry.created_at)}
                      </div>

                      {totalDeposits > 0 ? (
                        <div style={{ color: "#6b705c", fontSize: "12px", marginTop: "4px" }}>
                          {totalDeposits} deposit{totalDeposits === 1 ? "" : "s"} imported --
                          confirm the type on the Journal page.
                        </div>
                      ) : null}

                      {totalSkippedCutoff > 0 || totalSkippedZeroAmount > 0 || totalSkippedNotTracked > 0 ? (
                        <div style={{ color: "#6b705c", fontSize: "12px", marginTop: "4px" }}>
                          {[
                            totalSkippedCutoff > 0
                              ? `${totalSkippedCutoff} dated before 10/1/2026`
                              : null,
                            totalSkippedZeroAmount > 0
                              ? `${totalSkippedZeroAmount} were $0 placeholders`
                              : null,
                            totalSkippedNotTracked > 0
                              ? `${totalSkippedNotTracked} from an untracked account`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          {" -- skipped on purpose."}
                        </div>
                      ) : null}

                      {connectionErrors.length > 0 ? (
                        <div style={{ color: "#991b1b", fontSize: "12px", marginTop: "4px" }}>
                          {connectionErrors
                            .map((c) => `${safeText(c.institutionName) || "Connection"}: ${safeText(c.error)}`)
                            .join("; ")}
                        </div>
                      ) : null}

                      {balanceErrors.length > 0 ? (
                        <div style={{ color: "#92400e", fontSize: "12px", marginTop: "4px" }}>
                          Live balance not refreshed:{" "}
                          {balanceErrors
                            .map((c) => `${safeText(c.institutionName) || "Connection"}: ${safeText(c.balanceError)}`)
                            .join("; ")}
                        </div>
                      ) : null}

                      {noteText ? (
                        <div style={{ color: "#991b1b", fontSize: "12px", marginTop: "4px" }}>
                          {noteText}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
