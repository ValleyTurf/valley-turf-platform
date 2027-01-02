"use server";

// Shared team task list -- add, check off, edit, delete, with an optional
// day and customer. Same typed-args / {error} return pattern as other
// client-driven actions in this app.
import { revalidatePath } from "next/cache";
import { userWhoCan } from "@/lib/access";
import { supabaseServer } from "@/lib/supabase-server";

type Result = { error: string | null };

function refresh() {
  revalidatePath("/tasks");
  revalidatePath("/dashboard");
}

function clean(description: string, dueOn: string | null): { error: string } | { error: null; description: string; dueOn: string | null } {
  const trimmed = description.trim();
  if (!trimmed) return { error: "Enter a task." };
  if (dueOn && !/^\d{4}-\d{2}-\d{2}$/.test(dueOn)) return { error: "Pick a day." };
  return { error: null, description: trimmed, dueOn: dueOn || null };
}

const explain = (message: string) =>
  /due_on|jobber_client_id/.test(message) ? "Run migration 168 in Supabase first, then try again." : message;

export async function addTask(description: string, dueOn: string | null = null, clientId: string | null = null): Promise<Result> {
  const actor = await userWhoCan("tasks");
  if (!actor) return { error: "You must be signed in." };
  const task = clean(description, dueOn);
  if (task.error !== null) return { error: task.error };

  const { error } = await supabaseServer.from("tasks").insert({
    description: task.description,
    created_by_user_id: actor.id,
    created_by_name: actor.name,
    // Left out when blank, so plain tasks still save before migration 168.
    ...(task.dueOn ? { due_on: task.dueOn } : {}),
    ...(clientId ? { jobber_client_id: clientId } : {}),
  });
  if (error) return { error: explain(error.message) };
  refresh();
  return { error: null };
}

export async function toggleTask(id: string, isDone: boolean): Promise<Result> {
  const actor = await userWhoCan("tasks");
  if (!actor) return { error: "You must be signed in." };

  const now = new Date().toISOString();
  const { error } = await supabaseServer
    .from("tasks")
    .update({ is_done: isDone, completed_at: isDone ? now : null, updated_at: now })
    .eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return { error: null };
}

export async function editTask(id: string, description: string, dueOn: string | null): Promise<Result> {
  const actor = await userWhoCan("tasks");
  if (!actor) return { error: "You must be signed in." };
  const task = clean(description, dueOn);
  if (task.error !== null) return { error: task.error };

  const { error } = await supabaseServer
    .from("tasks")
    .update({ description: task.description, due_on: task.dueOn, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { error: explain(error.message) };
  refresh();
  return { error: null };
}

export async function deleteTask(id: string): Promise<Result> {
  const actor = await userWhoCan("tasks");
  if (!actor) return { error: "You must be signed in." };

  const { error } = await supabaseServer.from("tasks").delete().eq("id", id);
  if (error) return { error: error.message };
  refresh();
  return { error: null };
}
