// Pure helpers for the data backup (no database access here, so the
// logic can be unit tested). The actual export lives in lib/backup.ts.
//
// What is backed up: everything this app originates itself, plus the
// Jobber mirror tables so a restore doesn't depend on re-syncing from
// Jobber's API from scratch.
//
// Deliberately excluded (never put these in a downloadable file):
// - jobber_tokens, quickbooks_tokens, google_connections: sign-ins to other
//   services. The bank's is held back column by column, because bank_accounts
//   point at that table.
// - portal_login_tokens, push_subscriptions: login links and device keys.
// - REBUILDS_ITSELF below: bookkeeping the app fills in again.
// - The *_summary / *_financials / *_profitability / *_costing views:
//   derived data, recomputed from the tables below.
//
// The backup also carries the structure of the database (migration 169), so
// scripts/restore-backup.mjs can build a new one from the file alone. Every
// table has to be in one of the three lists here; a test checks migrations.

export type BackupTable = {
  table: string;
  // Explicit column list where something must be held back (e.g.
  // password_hash). "*" otherwise.
  columns?: string;
  // Only used until migration 169 is run. After that every table is read in
  // the order of its own key, so a page can't repeat or skip rows.
  orderBy?: string;
};

export const BACKUP_TABLES: BackupTable[] = [
  {
    table: "users",
    columns:
      "id, email, name, role, active, hourly_rate, last_login_at, created_at, updated_at",
  },
  // Customers and their details
  { table: "customers", orderBy: "id" },
  { table: "customer_addresses" },
  { table: "customer_contacts" },
  { table: "phone_originals" },
  { table: "customer_aliases" },
  { table: "customer_holds" },
  { table: "customer_merges" },
  { table: "customer_duplicate_dismissals" },
  { table: "customer_payment_methods" },
  { table: "customer_intelligence_exclusions" },
  { table: "referral_sources" },
  { table: "marketing_spend_rules" },
  { table: "unknown_contacts" },
  // Marketing
  { table: "campaigns" },
  { table: "leads" },
  { table: "scans" },
  { table: "site_pageviews" },
  { table: "site_events" },
  { table: "website_featured_reviews" },
  { table: "door_hanger_drops" },
  { table: "promo_campaigns" },
  { table: "promo_campaign_sends" },
  { table: "featured_gallery_photos" },
  { table: "hidden_gallery_photos" },
  { table: "before_after_pairs" },
  // Quotes
  { table: "quotes" },
  { table: "quote_tiers" },
  { table: "quote_addons" },
  { table: "quote_followup_rules" },
  { table: "quote_followups_sent" },
  { table: "quote_drafts" },
  // Invoices and money in
  { table: "invoices" },
  { table: "invoice_line_items" },
  { table: "invoice_ratings" },
  { table: "invoice_number_counters" },
  { table: "invoice_reminder_rules" },
  { table: "invoice_reminder_overrides" },
  { table: "invoice_reminder_snoozes" },
  { table: "invoice_reminders_sent" },
  { table: "payments" },
  { table: "recurring_charges" },
  { table: "autopay_charge_attempts" },
  { table: "stripe_payouts" },
  { table: "card_disputes" },
  { table: "deposit_invoice_matches" },
  { table: "deposit_payout_matches" },
  { table: "native_migration_invites" },
  { table: "native_migration_scheduled_sends" },
  // Jobs, visits, crew
  { table: "visit_assignments" },
  { table: "visit_notes" },
  { table: "visit_one_time_charges" },
  { table: "visit_time_logs" },
  { table: "shift_time_logs" },
  { table: "visit_reminder_rules" },
  { table: "visit_reminders_sent" },
  { table: "native_job_line_items" },
  { table: "native_job_number_counters" },
  { table: "tasks" },
  // Materials, equipment, costs
  { table: "materials" },
  { table: "equipment" },
  { table: "overhead_costs" },
  { table: "invoice_material_usage" },
  { table: "job_material_usage" },
  { table: "visit_material_usage", orderBy: "id" },
  { table: "equipment_usage" },
  { table: "visit_equipment_usage" },
  { table: "mileage_entries" },
  { table: "truck_service_log" },
  // Books
  { table: "expenses", orderBy: "id" },
  { table: "expense_category_rules" },
  {
    table: "bank_connections",
    // Everything but plaid_access_token.
    columns:
      "id, provider, plaid_item_id, institution_name, institution_id, status, cursor, last_synced_at, last_error, created_at, updated_at",
  },
  { table: "bank_accounts" },
  { table: "business_owners" },
  { table: "equipment_assets" },
  { table: "balance_sheets" },
  { table: "balance_sheet_items" },
  { table: "books_documents" },
  { table: "file_copies" },
  { table: "month_closes" },
  { table: "cfo_memos" },
  // Messaging
  { table: "contact_history", orderBy: "id" },
  { table: "jobber_messages", orderBy: "id" },
  { table: "jobber_records", orderBy: "id" },
  { table: "customer_emails", orderBy: "id" },
  { table: "gmail_mailboxes" },
  { table: "gmail_skipped_customers" },
  { table: "portal_messages" },
  { table: "voicemail_transcripts" },
  { table: "portal_service_requests" },
  { table: "message_threads_handled" },
  { table: "scheduled_messages" },
  { table: "saved_replies" },
  { table: "review_requests_sent" },
  { table: "customer_reviews" },
  // Settings
  { table: "service_pricing" },
  { table: "skipped_search_cities" },
  { table: "map_rank_phrases" },
  { table: "watched_companies" },
  { table: "map_rank_scans" },
  { table: "service_included_items" },
  { table: "schedule_service_colors" },
  { table: "tip_assignments" },
  { table: "knowledge_base_articles" },
  { table: "role_permissions" },
  { table: "access_switches", orderBy: "who" },
  { table: "business_settings" },
  { table: "auto_invoice_settings" },
  { table: "monthly_invoice_settings", orderBy: "jobber_client_id" },
  { table: "monthly_invoices_made", orderBy: "created_at" },
  { table: "daily_digest_settings" },
  { table: "review_request_settings" },
  { table: "quickbooks_settings" },
  { table: "user_push_preferences" },
  // History
  { table: "audit_log", orderBy: "id" },
  // Jobber mirror
  { table: "jobber_jobs" },
  { table: "jobber_invoices", orderBy: "id" },
  { table: "jobber_visits", orderBy: "id" },
  { table: "jobber_payments" },
  { table: "jobber_payouts" },
  { table: "jobber_payment_fees" },
  { table: "jobber_job_notes" },
  { table: "jobber_visit_labor" },
  { table: "jobber_quote_price_archive" },
];

// Tables that must never appear in a backup file.
export const NEVER_BACK_UP = [
  "jobber_tokens",
  "quickbooks_tokens",
  "google_connections",
  "portal_login_tokens",
  "push_subscriptions",
  "login_attempts",
];

// Left out on purpose: the app fills these in again by itself.
export const REBUILDS_ITSELF = [
  "stripe_webhook_events",
  "jobber_webhook_events",
  "jobber_sync_runs",
  "jobber_sync_status",
  "jobber_job_notes_sync_state",
  "jobber_turf_size_sync_state",
  "jobber_visit_labor_sync_state",
  "scheduled_job_alerts",
  "route_cache",
  "web_vitals",
];

// Tables in the database that nobody decided about: they'd be missing from
// a restore, so the backup reports them.
export function unlistedTables(existing: string[]): string[] {
  const known = new Set([...BACKUP_TABLES.map((t) => t.table), ...NEVER_BACK_UP, ...REBUILDS_ITSELF]);
  return existing.filter((table) => !known.has(table)).sort();
}

// What backup_schema() hands back: statements that build an empty copy of
// the database (before the rows go in, and after), and each table's key.
export type DatabaseStructure = {
  before: string[];
  after: string[];
  skipped: string[];
  tables: Record<string, string[]>;
};

// scripts/restore-backup.mjs splits on this line.
export const STATEMENT_BREAK = "-- next --";

export function structureSql(statements: string[]): string {
  return statements.map((s) => `${s.trim().replace(/;$/, "")};`).join(`\n${STATEMENT_BREAK}\n`) + "\n";
}

export const RESTORE_NOTES = `How to rebuild the CRM's database from this file

1. Make a new, empty Supabase project and copy its connection string.
2. In the CRM's code folder, run:
     npm install --no-save pg
     node scripts/restore-backup.mjs <this file> --to "<connection string>"
   It builds the tables, loads every row, and checks the counts against
   MANIFEST.txt. It refuses to touch a database that already has tables.
3. Passwords aren't in the backup. The script prints a temporary one for
   the first admin; everyone else is reset from the Team page.
4. Point Vercel at the new project (its URL and keys), then reconnect the
   bank feed and Google. Their sign-ins aren't in the backup either.

5. Photos and documents are in Google Drive, in "Photos and files" next to
   the backups. Download that folder, unzip it, and run:
     node scripts/restore-files.mjs <folder> --to <project URL> --key <service role key>

To practice without touching anything real:
     npm install --no-save @electric-sql/pglite
     node scripts/restore-backup.mjs <this file> --practice
`;

export type TableResult = {
  table: string;
  rows: number;
  error: string | null;
};

export type BackupSummary = {
  tables: number;
  rows: number;
  failedTables: string[];
};

export function summarizeBackup(results: TableResult[]): BackupSummary {
  return {
    tables: results.filter((r) => !r.error).length,
    rows: results.reduce((sum, r) => sum + (r.error ? 0 : r.rows), 0),
    failedTables: results.filter((r) => r.error).map((r) => r.table),
  };
}

export function backupFileName(date: Date): string {
  return `valley-turf-backup-${date.toISOString().slice(0, 10)}.zip`;
}

// Names are date-stamped, so a reverse sort is newest-first. Returns the
// files that fall outside the newest `keep`. Anything that is not one of
// our backup files is never touched.
export function backupsToDelete(names: string[], keep: number): string[] {
  const ours = names
    .filter((n) => /^valley-turf-backup-\d{4}-\d{2}-\d{2}\.zip$/.test(n))
    .sort()
    .reverse();

  return ours.slice(Math.max(keep, 1));
}

export function manifestText(
  generatedAt: Date,
  results: TableResult[]
): string {
  const summary = summarizeBackup(results);
  const lines = [
    "Valley Turf Revival data backup",
    `Created: ${generatedAt.toISOString()}`,
    `Tables saved: ${summary.tables}`,
    `Rows saved: ${summary.rows}`,
    "",
  ];

  if (summary.failedTables.length > 0) {
    lines.push(
      `Tables that could NOT be saved (${summary.failedTables.length}):`
    );
    for (const r of results.filter((x) => x.error)) {
      lines.push(`  ${r.table}: ${r.error}`);
    }
    lines.push("");
  }

  lines.push("Rows per table:");
  for (const r of results) {
    lines.push(`  ${r.table}: ${r.error ? "FAILED" : r.rows}`);
  }

  return lines.join("\n") + "\n";
}
