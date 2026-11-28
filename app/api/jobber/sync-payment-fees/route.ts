// Syncs the real per-transaction credit-card/ACH processing fee data —
// see supabase/migrations/022_add_jobber_payment_fees.sql for the full
// story of why this is a separate sync/table from both sync-payments.ts
// (Invoice.paymentRecords, a plain fee-less PaymentRecord type) and
// sync-payouts.ts (PayoutRecord.feeAmount, confirmed always 0 on this
// account). This one goes through the top-level Query.paymentRecords
// field, which resolves to the polymorphic PaymentRecordInterface, and
// pulls feeAmount/surchargeAmount via inline fragments on the concrete
// JobberPaymentsCreditCardPaymentRecord/JobberPaymentsACHPaymentRecord
// types. Same shape as every other sync-*.ts route in this app.
import { NextResponse } from "next/server";
import { jobberGraphQL } from "@/lib/jobber";
import { supabaseServer } from "@/lib/supabase-server";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import {
  checkNotAlreadyRunning,
  completeSyncRun,
  failSyncRun,
  fetchPageWithThrottleRetry,
  startSyncRun,
} from "@/lib/jobberSyncTracking";
import { recordJobberProcessingFeeExpensesBatch } from "@/lib/paymentFeeExpenses";
import {
  STOP_AFTER_UNCHANGED_PAGES,
  detectOrder,
  isUnchanged,
  planSync,
  type PaymentFeeSyncMeta,
  type StoredFee,
} from "@/lib/paymentFeeSyncLogic";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SYNC_TYPE = "payment-fees";

type JobberInvoiceRef = {
  id: string;
};

type JobberPaymentFeeRecord = {
  __typename: string;
  id: string;
  amount: number | string | null;
  entryDate: string | null;
  adjustmentType: string | null;
  paymentType: string | null;
  invoice: JobberInvoiceRef | null;
  feeAmount: number | string | null;
  surchargeAmount: number | string | null;
};

type PaymentFeesPage = {
  paymentRecords: {
    nodes: JobberPaymentFeeRecord[];
    pageInfo: {
      endCursor: string | null;
      hasNextPage: boolean;
    };
  };
};

type GraphQLResult<T> = {
  data: T | null;
  errors: Array<{ message: string }> | null;
};

type PaymentFeeUpsert = {
  jobber_payment_record_id: string;
  jobber_invoice_id: string | null;
  record_typename: string | null;
  payment_type: string | null;
  adjustment_type: string | null;
  amount: number;
  fee_amount: number;
  surcharge_amount: number;
  entry_date: string | null;
  updated_at: string;
};

const PAYMENT_FEE_BATCH_SIZE = 50;
const PAGE_DELAY_MS = 500;
// Stop a run cleanly before the platform kills it. A run that stops
// early never marks itself a completed full scan, so the next run
// simply tries again.
const TIME_BUDGET_MS = 240_000;

function sleep(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function cleanText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const cleaned = String(value).trim();
  return cleaned ? cleaned : null;
}

// entryDate is a real ISO8601DateTime timestamp — see lib/phoenixDate.ts
// for why converting to UTC before slicing off the date shifts anything
// that happened in the evening Phoenix time onto the wrong calendar day.
const cleanDate = toPhoenixDateString;

// Unlike PayoutRecord (Int, cents), Round 9's real query confirmed this
// path's amount/feeAmount/surchargeAmount are Floats already in dollars
// (e.g. feeAmount 3.93 on a $125 amount) — no /100 conversion here.
function cleanAmount(value: number | string | null | undefined): number {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function formatPaymentFee(record: JobberPaymentFeeRecord): PaymentFeeUpsert {
  return {
    jobber_payment_record_id: record.id,
    jobber_invoice_id: record.invoice?.id ?? null,
    record_typename: cleanText(record.__typename),
    payment_type: cleanText(record.paymentType),
    adjustment_type: cleanText(record.adjustmentType),
    amount: cleanAmount(record.amount),
    fee_amount: cleanAmount(record.feeAmount),
    surcharge_amount: cleanAmount(record.surchargeAmount),
    entry_date: cleanDate(record.entryDate),
    updated_at: new Date().toISOString(),
  };
}

const PAYMENT_FEES_QUERY = `
  query GetPaymentRecordsPage($limit: Int!, $cursor: String) {
    paymentRecords(first: $limit, after: $cursor) {
      nodes {
        __typename
        id
        amount
        entryDate
        adjustmentType
        paymentType
        invoice {
          id
        }
        ... on JobberPaymentsCreditCardPaymentRecord {
          feeAmount
          surchargeAmount
        }
        ... on JobberPaymentsACHPaymentRecord {
          feeAmount
        }
      }
      pageInfo {
        endCursor
        hasNextPage
      }
    }
  }
`;

async function fetchPaymentFeesPage(
  cursor: string | null,
  pageNumber: number
): Promise<{ response: GraphQLResult<PaymentFeesPage>; throttleRetries: number }> {
  return fetchPageWithThrottleRetry<PaymentFeesPage>(
    () =>
      jobberGraphQL<PaymentFeesPage>(PAYMENT_FEES_QUERY, {
        limit: PAYMENT_FEE_BATCH_SIZE,
        cursor,
      }),
    { pageNumber, label: "payment fee page" }
  );
}

// The last successful run's saved bookmarks (list order, resume cursor,
// when the last full scan finished).
async function loadPreviousMeta(): Promise<PaymentFeeSyncMeta | null> {
  const { data, error } = await supabaseServer
    .from("jobber_sync_runs")
    .select("metadata")
    .eq("sync_type", SYNC_TYPE)
    .eq("status", "success")
    .order("completed_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data?.metadata) return null;

  const meta = (data.metadata as { paymentFeeSync?: PaymentFeeSyncMeta })
    .paymentFeeSync;

  return meta ?? null;
}

async function loadStoredFees(
  ids: string[]
): Promise<Map<string, StoredFee>> {
  const stored = new Map<string, StoredFee>();

  const { data, error } = await supabaseServer
    .from("jobber_payment_fees")
    .select("jobber_payment_record_id, amount, fee_amount, surcharge_amount")
    .in("jobber_payment_record_id", ids);

  if (error) {
    throw new Error(`Supabase failed reading stored payment fees: ${error.message}`);
  }

  for (const row of data ?? []) {
    stored.set(row.jobber_payment_record_id, {
      amount: cleanAmount(row.amount),
      fee_amount: cleanAmount(row.fee_amount),
      surcharge_amount: cleanAmount(row.surcharge_amount),
    });
  }

  return stored;
}

async function syncPaymentFees() {
  const startedMs = Date.now();
  const now = new Date();

  const plan = planSync(await loadPreviousMeta(), now);

  let cursor: string | null = plan.startCursor;
  let hasNextPage = true;
  let pageNumber = 0;

  let recordsReceived = 0;
  let recordsSaved = 0;
  let expensesSaved = 0;
  let throttleRetries = 0;
  let unchangedStreak = 0;
  let reachedEnd = false;
  let stoppedEarly = false;

  let firstEntryDate: string | null = null;
  let lastEntryDate: string | null = null;
  let lastCursor: string | null = plan.startCursor;

  const warnings: string[] = [];

  while (hasNextPage) {
    pageNumber += 1;

    if (pageNumber > 250) {
      warnings.push("Sync stopped after 250 payment fee pages for safety.");
      stoppedEarly = true;
      break;
    }

    if (Date.now() - startedMs > TIME_BUDGET_MS) {
      warnings.push("Sync stopped at its time budget; the next run continues.");
      stoppedEarly = true;
      break;
    }

    const pageResult = await fetchPaymentFeesPage(cursor, pageNumber);
    const jobberResponse = pageResult.response;
    throttleRetries += pageResult.throttleRetries;

    if (jobberResponse.errors?.length) {
      const message = jobberResponse.errors
        .map((error) => error.message)
        .filter(Boolean)
        .join(", ");

      throw new Error(
        message || `Jobber failed on payment fee page ${pageNumber}.`
      );
    }

    const records = jobberResponse.data?.paymentRecords?.nodes ?? [];
    const pageInfo = jobberResponse.data?.paymentRecords?.pageInfo;

    recordsReceived += records.length;

    if (records.length > 0) {
      if (pageNumber === 1 || firstEntryDate === null) {
        firstEntryDate = records[0].entryDate;
      }
      lastEntryDate = records[records.length - 1].entryDate ?? lastEntryDate;

      const rows = records.map(formatPaymentFee);

      // Only write what is new or changed. A full scan still reads every
      // page but skips the writes for rows that already match.
      const stored = await loadStoredFees(
        rows.map((row) => row.jobber_payment_record_id)
      );
      const changed = rows.filter(
        (row) => !isUnchanged(stored.get(row.jobber_payment_record_id), row)
      );

      if (changed.length > 0) {
        const { error: upsertError } = await supabaseServer
          .from("jobber_payment_fees")
          .upsert(changed, {
            onConflict: "jobber_payment_record_id",
            ignoreDuplicates: false,
          });

        if (upsertError) {
          throw new Error(
            `Supabase failed on payment fee page ${pageNumber}: ${upsertError.message}`
          );
        }

        recordsSaved += changed.length;

        unchangedStreak = 0;
      } else {
        unchangedStreak += 1;
      }

      // Ryan (2026-10-13): each non-zero fee is also logged as its own
      // pre-categorized expense row. Idempotent on
      // jobber_payment_record_id (see lib/paymentFeeExpenses.ts) and
      // batched per page so a run stays fast. A full scan re-checks every
      // record's expense, not just changed ones: the old per-record
      // version saved fee rows but could be killed before logging their
      // expenses, so a fee row can exist without its expense.
      const expenseSource = plan.mode === "full" ? rows : changed;
      const expenseResult = await recordJobberProcessingFeeExpensesBatch(
        expenseSource.map((row) => ({
          jobberPaymentRecordId: row.jobber_payment_record_id,
          feeAmount: row.fee_amount,
          surchargeAmount: row.surcharge_amount,
          expenseDate: row.entry_date,
        }))
      );
      expensesSaved += expenseResult.saved;

      if (expenseResult.failed > 0) {
        warnings.push(
          `${expenseResult.failed} fee expenses on page ${pageNumber} failed to save.`
        );
      }
    }

    hasNextPage = pageInfo?.hasNextPage ?? false;
    cursor = pageInfo?.endCursor ?? null;
    if (cursor) lastCursor = cursor;

    if (!hasNextPage) {
      reachedEnd = true;
      break;
    }

    if (!cursor) {
      warnings.push(
        `Jobber reported another payment fee page after page ${pageNumber}, but no cursor was returned.`
      );
      stoppedEarly = true;
      break;
    }

    // Newest-first lists: once two pages in a row hold nothing new, the
    // rest is old history that is already saved.
    if (
      plan.mode === "incremental" &&
      plan.order === "newest_first" &&
      unchangedStreak >= STOP_AFTER_UNCHANGED_PAGES
    ) {
      break;
    }

    await sleep(PAGE_DELAY_MS);
  }

  const fullScanDone = plan.mode === "full" && reachedEnd && !stoppedEarly;

  const order =
    plan.mode === "full"
      ? detectOrder(firstEntryDate, lastEntryDate)
      : plan.order;

  const nextMeta: PaymentFeeSyncMeta = {
    order,
    endCursor: lastCursor,
    fullScanAt: fullScanDone ? now.toISOString() : plan.fullScanAt,
  };

  return {
    mode: plan.mode,
    recordsReceived,
    recordsSaved,
    expensesSaved,
    pagesProcessed: pageNumber,
    throttleRetries,
    warnings,
    nextMeta,
  };
}

export async function GET() {
  let syncRunId: string | null = null;

  try {
    const alreadyRunning = await checkNotAlreadyRunning(SYNC_TYPE);

    if (alreadyRunning) {
      return NextResponse.json(
        {
          success: false,
          alreadyRunning: true,
          message: "A Jobber payment fee sync is already running.",
          lastStartedAt: alreadyRunning.lastStartedAt,
        },
        { status: 409 }
      );
    }

    syncRunId = await startSyncRun(SYNC_TYPE);

    const syncResult = await syncPaymentFees();

    await completeSyncRun(SYNC_TYPE, syncRunId, {
      recordsReceived: syncResult.recordsReceived,
      recordsSaved: syncResult.recordsSaved,
      pagesProcessed: syncResult.pagesProcessed,
      throttleRetries: syncResult.throttleRetries,
      metadata: {
        warnings: syncResult.warnings,
        mode: syncResult.mode,
        expensesSaved: syncResult.expensesSaved,
        paymentFeeSync: syncResult.nextMeta,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Jobber payment fees synchronized successfully.",
      ...syncResult,
    });
  } catch (error) {
    console.error("Jobber payment fee sync failed:", error);

    const errorMessage =
      error instanceof Error
        ? error.message
        : "An unknown payment fee sync error occurred.";

    if (syncRunId) {
      await failSyncRun(SYNC_TYPE, syncRunId, errorMessage);
    }

    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: 500 }
    );
  }
}
