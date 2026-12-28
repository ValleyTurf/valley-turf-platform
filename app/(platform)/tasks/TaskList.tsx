"use client";

// Interactive half of /tasks. No local copy of the list is held in state:
// each server action re-renders the page with fresh data.
import { useState, useTransition, type FormEvent, type ReactNode } from "react";
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";
import { formatDateOnly } from "@/lib/format";
import type { Task } from "@/lib/tasks";
import { addTask, deleteTask, editTask, toggleTask } from "./actions";

const INPUT = "rounded-xl border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37]";
const LINK = "text-xs font-bold hover:underline disabled:opacity-50";

export default function TaskList({ tasks, today }: { tasks: Task[]; today: string }) {
  const [newTask, setNewTask] = useState("");
  const [newDay, setNewDay] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<{ id: string; text: string; day: string } | null>(null);

  const run = (work: () => Promise<{ error: string | null }>, after?: () => void) =>
    startTransition(async () => {
      const result = await work().catch(() => ({ error: "Didn't save. Try again." }));
      setError(result.error);
      if (!result.error) after?.();
    });

  const open = tasks.filter((t) => !t.is_done);
  const byDay = (a: Task, b: Task) => (a.due_on ?? "").localeCompare(b.due_on ?? "");
  const due = open.filter((t) => t.due_on && t.due_on <= today).sort(byDay);
  const later = open.filter((t) => t.due_on && t.due_on > today).sort(byDay);
  const anytime = open.filter((t) => !t.due_on);
  const done = tasks.filter((t) => t.is_done);

  function add(event: FormEvent) {
    event.preventDefault();
    if (!newTask.trim()) return;
    run(
      () => addTask(newTask, newDay || null),
      () => {
        setNewTask("");
        setNewDay("");
      }
    );
  }

  const row = (task: Task) => (
    <li key={task.id} className="flex items-start gap-3 rounded-xl border border-[#e6e2d8] px-3 py-2">
      <input
        type="checkbox"
        checked={task.is_done}
        onChange={() => run(() => toggleTask(task.id, !task.is_done))}
        disabled={isPending || editing?.id === task.id}
        aria-label={task.is_done ? "Mark not done" : "Mark done"}
        className="mt-1 h-4 w-4 accent-[#174734]"
      />
      {editing?.id === task.id ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (editing.text.trim()) run(() => editTask(task.id, editing.text, editing.day || null), () => setEditing(null));
          }}
          className="flex flex-1 flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={editing.text}
            onChange={(event) => setEditing({ ...editing, text: event.target.value })}
            autoFocus
            aria-label="Task"
            className={`min-w-40 flex-1 ${INPUT}`}
          />
          <input
            type="date"
            value={editing.day}
            onChange={(event) => setEditing({ ...editing, day: event.target.value })}
            aria-label="Day"
            className={INPUT}
          />
          <button type="submit" disabled={isPending || !editing.text.trim()} className={`${LINK} text-[#174734]`}>
            Save
          </button>
          <button type="button" onClick={() => setEditing(null)} disabled={isPending} className={`${LINK} text-[#6b705c]`}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-semibold ${task.is_done ? "text-[#6b705c] line-through" : ""}`}>{task.description}</p>
            <p className="text-xs text-[#9c9887]">
              {task.due_on && (
                <span className={!task.is_done && task.due_on < today ? "font-bold text-red-700" : "font-bold text-[#9c7a20]"}>
                  {task.due_on === today ? "Today" : formatDateOnly(task.due_on)}
                </span>
              )}
              {task.customer && (
                <>
                  {task.due_on ? " · " : ""}
                  <Link href={`/customers/${encodeURIComponent(task.customer.id)}`} className="font-semibold text-[#174734] underline">
                    {task.customer.name}
                  </Link>
                </>
              )}
              {task.created_by_name && `${task.due_on || task.customer ? " · " : ""}Added by ${task.created_by_name}`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setEditing({ id: task.id, text: task.description, day: task.due_on ?? "" });
            }}
            disabled={isPending}
            className={`${LINK} text-[#174734]`}
          >
            Edit
          </button>
          <button type="button" onClick={() => run(() => deleteTask(task.id))} disabled={isPending} className={`${LINK} text-red-600`}>
            Delete
          </button>
        </>
      )}
    </li>
  );

  const group = (title: string, list: Task[]): ReactNode =>
    list.length > 0 && (
      <section className="rounded-2xl bg-white p-4 shadow">
        <h2 className="mb-3 text-sm font-bold">{title}</h2>
        <ul className="space-y-2">{list.map(row)}</ul>
      </section>
    );

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex flex-wrap gap-2 rounded-2xl bg-white p-4 shadow">
        <input
          type="text"
          value={newTask}
          onChange={(event) => setNewTask(event.target.value)}
          placeholder="Add a task"
          aria-label="New task"
          className={`min-w-48 flex-1 ${INPUT}`}
        />
        <input type="date" value={newDay} onChange={(event) => setNewDay(event.target.value)} aria-label="Day, optional" className={INPUT} />
        <button type="submit" disabled={isPending || !newTask.trim()} className={buttonClass("primary")}>
          Add
        </button>
      </form>

      {error && <p className="rounded-2xl border border-red-200 bg-white p-3 text-sm font-semibold text-red-700">{error}</p>}

      {open.length === 0 && <p className="rounded-2xl bg-white p-4 text-sm text-[#6b705c] shadow">Nothing on the list.</p>}
      <div className="grid items-start gap-4 lg:grid-cols-[repeat(auto-fit,minmax(22rem,1fr))]">
        {group("Due", due)}
        {group("Any time", anytime)}
        {group("Coming up", later)}
      </div>

      {done.length > 0 && (
        <details className="rounded-2xl bg-white p-4 shadow">
          <summary className="cursor-pointer text-sm font-bold text-[#6b705c]">Done ({done.length})</summary>
          <ul className="mt-3 space-y-2">{done.map(row)}</ul>
        </details>
      )}
    </div>
  );
}
