"use server";

// Year-End Books actions. Same access as the page itself (the financials
// permission).
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";
import { recordAuditLog, type AuditAction } from "@/lib/auditLog";
import { FIRST_BOOKS_YEAR, loadOwners, loadYearEndBooks, phoenixToday } from "@/lib/yearEnd";
import { ASSET_GROUPS, GROUP_LABEL, LIABILITY_GROUPS, sheetTotals, type SheetLine } from "@/lib/yearEndLogic";

const PATH = "/revenue/year-end";

async function requireBooks() {
  const user = await getCurrentUser();
  if (!user || !isPathAllowedForRole(PATH, user.role, await getRolePermissions())) {
    throw new Error("You don't have access to Financials.");
  }
  return user;
}

type Actor = Awaited<ReturnType<typeof requireBooks>>;

async function done(
  actor: Actor,
  action: AuditAction,
  entityType: string,
  entityId: string,
  entityLabel: string,
  changes: { before?: Record<string, unknown> | null; after?: Record<string, unknown> | null }
) {
  await recordAuditLog({ actor, action, entityType, entityId, entityLabel, ...changes });
  revalidatePath(PATH);
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();

function amount(form: FormData, key: string): number {
  const value = Number(text(form, key).replace(/[$,]/g, ""));
  if (!Number.isFinite(value)) throw new Error("Enter amounts as numbers.");
  return Math.round(value * 100) / 100;
}

function day(form: FormData, key: string): string {
  const value = text(form, key);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Pick a date.");
  return value;
}

function yearOf(form: FormData): number {
  const year = Number(form.get("year"));
  if (!Number.isInteger(year) || year < FIRST_BOOKS_YEAR || year > 2100) throw new Error("Pick a year.");
  return year;
}

// The numbers the first year starts with, typed in from QuickBooks.
export async function saveStartingNumbers(form: FormData): Promise<void> {
  const actor = await requireBooks();
  const asOf = `${FIRST_BOOKS_YEAR - 1}-12-31`;
  const lines: SheetLine[] = [...ASSET_GROUPS, ...LIABILITY_GROUPS]
    .map((group) => ({ group, label: GROUP_LABEL[group], amount: amount(form, group) }))
    .filter((line) => line.amount !== 0);
  const { equity } = sheetTotals(lines);

  const { error } = await supabaseServer.from("balance_sheets").upsert({
    as_of: asOf,
    source: "entered",
    lines,
    equity,
    saved_by_name: actor.name,
    saved_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Couldn't save the starting numbers: ${error.message}`);
  await done(actor, "update", "balance_sheet", asOf, `Starting numbers ${asOf}`, { after: { equity } });
}

// Keeps a copy of a finished year, so later edits don't move it.
export async function saveYearEnd(form: FormData): Promise<void> {
  const actor = await requireBooks();
  const year = yearOf(form);
  const books = await loadYearEndBooks(year);
  if (!books.yearOver) throw new Error(`${year} isn't over yet.`);
  if (books.stripeError) throw new Error("Stripe couldn't be reached. Try again in a minute.");

  const { error } = await supabaseServer.from("balance_sheets").upsert({
    as_of: books.asOf,
    source: "saved",
    lines: books.lines,
    equity: books.totals.equity,
    saved_by_name: actor.name,
    saved_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Couldn't save the balance sheet: ${error.message}`);
  await done(actor, "update", "balance_sheet", books.asOf, `Balance sheet ${books.asOf}`, {
    before: books.saved ? { equity: books.saved.equity } : null,
    after: { equity: books.totals.equity },
  });
}

export async function addSheetItem(form: FormData): Promise<void> {
  const actor = await requireBooks();
  const row = {
    year: yearOf(form),
    side: text(form, "side") === "asset" ? "asset" : "liability",
    name: text(form, "name"),
    amount: amount(form, "amount"),
  };
  if (!row.name || row.amount <= 0) throw new Error("Enter a name and an amount.");
  const { data, error } = await supabaseServer.from("balance_sheet_items").insert(row).select("id").single();
  if (error) throw new Error(`Couldn't add it: ${error.message}`);
  await done(actor, "create", "balance_sheet_item", data.id as string, row.name, { after: row });
}

export async function removeSheetItem(id: string): Promise<void> {
  const actor = await requireBooks();
  const { data, error } = await supabaseServer
    .from("balance_sheet_items")
    .delete()
    .eq("id", id)
    .select("year, side, name, amount")
    .maybeSingle();
  if (error) throw new Error(`Couldn't remove it: ${error.message}`);
  if (data) await done(actor, "delete", "balance_sheet_item", id, data.name as string, { before: data });
}

export async function setAccountOnSheet(id: string, onSheet: boolean): Promise<void> {
  const actor = await requireBooks();
  const { data, error } = await supabaseServer
    .from("bank_accounts")
    .update({ on_balance_sheet: onSheet })
    .eq("id", id)
    .select("name")
    .maybeSingle();
  if (error) throw new Error(`Couldn't change the account: ${error.message}`);
  await done(actor, "update", "bank_account", id, (data?.name as string) ?? "Account", {
    before: { on_balance_sheet: !onSheet },
    after: { on_balance_sheet: onSheet },
  });
}

export async function addEquipment(form: FormData): Promise<void> {
  const actor = await requireBooks();
  const expenseId = text(form, "expense_id") || null;
  const row = {
    name: text(form, "name"),
    purchased_on: day(form, "purchased_on"),
    cost: amount(form, "cost"),
    life_years: Math.min(40, Math.max(1, Math.round(Number(form.get("life_years")) || 5))),
    expense_id: expenseId,
    in_expenses: expenseId !== null || form.get("in_expenses") === "on",
    notes: text(form, "notes") || null,
  };
  if (!row.name || row.cost <= 0) throw new Error("Enter a name and what it cost.");
  const { data, error } = await supabaseServer.from("equipment_assets").insert(row).select("id").single();
  if (error?.code === "23505") throw new Error("That purchase is already on the list.");
  if (error) throw new Error(`Couldn't add it: ${error.message}`);
  await done(actor, "create", "equipment_asset", data.id as string, row.name, { after: row });
}

export async function markEquipmentSold(id: string, form: FormData): Promise<void> {
  const actor = await requireBooks();
  const sold = { sold_on: day(form, "sold_on"), sold_for: amount(form, "sold_for") };
  if (sold.sold_on > phoenixToday()) throw new Error("The sale date can't be in the future.");
  const { data, error } = await supabaseServer
    .from("equipment_assets")
    .update(sold)
    .eq("id", id)
    .lte("purchased_on", sold.sold_on)
    .select("name")
    .maybeSingle();
  if (error) throw new Error(`Couldn't save the sale: ${error.message}`);
  if (!data) throw new Error("The sale date is before it was bought.");
  await done(actor, "update", "equipment_asset", id, data.name as string, { before: {}, after: sold });
}

export async function removeEquipment(id: string): Promise<void> {
  const actor = await requireBooks();
  const { data, error } = await supabaseServer
    .from("equipment_assets")
    .delete()
    .eq("id", id)
    .select("name, purchased_on, cost")
    .maybeSingle();
  if (error) throw new Error(`Couldn't remove it: ${error.message}`);
  if (data) await done(actor, "delete", "equipment_asset", id, data.name as string, { before: data });
}

const OWNER_TYPES = ["owner_draw", "owner_contribution"];
const PLAIN_TYPES = ["revenue_deposit", "other_income", "internal_transfer"];

// Says what a money movement really was. `choice` is "owner_draw:<owner>",
// "owner_contribution:<owner>", or one of the plain types.
export async function fileMovement(expenseId: string, choice: string): Promise<{ error: string | null }> {
  try {
    const actor = await requireBooks();
    const [type, ownerId = ""] = choice.split(":");
    let owner: string | null = null;
    if (OWNER_TYPES.includes(type)) {
      if (!(await loadOwners()).some((o) => o.id === ownerId)) return { error: "Pick an owner." };
      owner = ownerId;
    } else if (!PLAIN_TYPES.includes(type)) {
      return { error: "Pick what it was." };
    }

    const { data: before } = await supabaseServer
      .from("expenses")
      .select("vendor, description, ledger_type, owner_id")
      .eq("id", expenseId)
      // Only money movements: a real expense is changed on Expenses.
      .not("ledger_type", "is", null)
      .maybeSingle();
    if (!before) return { error: "That entry is gone. Refresh the page." };

    const { error } = await supabaseServer
      .from("expenses")
      .update({
        ledger_type: type,
        owner_id: owner,
        status: "categorized",
        staff_reviewed: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", expenseId);
    if (error) return { error: error.message };

    await done(actor, "update", "expense", expenseId, (before.vendor ?? before.description ?? "Entry") as string, {
      before: { ledger_type: before.ledger_type, owner_id: before.owner_id },
      after: { ledger_type: type, owner_id: owner },
    });
    revalidatePath("/expenses/journal");
    return { error: null };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Couldn't save." };
  }
}
