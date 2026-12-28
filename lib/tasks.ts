// The shared task list. A task can have a day it should come up, and a
// customer it's about (migration 168; Ryan, 2026-12-27).
import "server-only";
import { formatDateOnly } from "@/lib/format";
import { phoenixToday } from "@/lib/phoenixDate";
import { selectByIds } from "@/lib/selectByIds";
import { supabaseServer } from "@/lib/supabase-server";

export type Task = {
  id: string;
  description: string;
  is_done: boolean;
  created_by_name: string | null;
  created_at: string;
  due_on: string | null;
  customer: { id: string; name: string } | null;
};

const COLUMNS = "id, description, is_done, created_by_name, created_at";

type Row = Omit<Task, "customer"> & { jobber_client_id: string | null };

async function withCustomers(rows: Row[]): Promise<Task[]> {
  const { rows: customers } = await selectByIds<{ jobber_client_id: string; full_name: string | null; company_name: string | null }>(
    "customers",
    "jobber_client_id, full_name, company_name",
    "jobber_client_id",
    rows.map((r) => r.jobber_client_id ?? "")
  );
  const names = new Map(customers.map((c) => [c.jobber_client_id, c.full_name || c.company_name || "Unnamed customer"]));
  return rows.map(({ jobber_client_id: id, ...task }) => ({ ...task, customer: id && names.has(id) ? { id, name: names.get(id)! } : null }));
}

export async function loadTasks(): Promise<{ tasks: Task[]; error: string | null }> {
  const load = (columns: string) =>
    supabaseServer.from("tasks").select(columns).order("is_done", { ascending: true }).order("created_at", { ascending: true });
  let result = await load(`${COLUMNS}, due_on, jobber_client_id`);
  // Before migration 168 there are no dates.
  if (result.error) result = await load(COLUMNS);
  if (result.error) return { tasks: [], error: result.error.message };
  const rows = (result.data as unknown as Partial<Row>[]).map((r) => ({ due_on: null, jobber_client_id: null, ...r }) as Row);
  return { tasks: await withCustomers(rows), error: null };
}

// Open tasks whose day is today or already past, oldest first.
export async function listDueTasks(): Promise<Task[]> {
  const { data, error } = await supabaseServer
    .from("tasks")
    .select(`${COLUMNS}, due_on, jobber_client_id`)
    .eq("is_done", false)
    .lte("due_on", phoenixToday())
    .order("due_on", { ascending: true });
  return error ? [] : withCustomers(data as unknown as Row[]);
}

export function taskLine(task: Task): string {
  const late = task.due_on && task.due_on < phoenixToday() ? ` (since ${formatDateOnly(task.due_on)})` : "";
  return `${task.description}${task.customer ? ` - ${task.customer.name}` : ""}${late}`;
}
