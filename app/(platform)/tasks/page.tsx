export const dynamic = "force-dynamic";
export const revalidate = 0;

// Shared team task list. Gated under general_access, same section as
// Dashboard, Schedule, and Customer Map.
import { PageHeader, PageShell } from "@/app/components/ui";
import { phoenixToday } from "@/lib/phoenixDate";
import { loadTasks } from "@/lib/tasks";
import TaskList from "./TaskList";

export default async function TasksPage() {
  const { tasks, error } = await loadTasks();

  return (
    <PageShell maxWidth="max-w-[1800px]">
      <PageHeader kicker="Operations" title="Task List" />
      {error ? (
        <p className="rounded-2xl border border-red-200 bg-white p-5 text-sm font-semibold text-red-700 shadow">{error}</p>
      ) : (
        <TaskList tasks={tasks} today={phoenixToday()} />
      )}
    </PageShell>
  );
}
