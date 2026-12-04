// Pure helpers for the "Turn off in Jobber" list (no server imports).
// A customer who switched to native payments still has billing set up in
// Jobber until someone turns it off there; this orders that to-do list.

export type JobberOffCandidate = {
  jobberClientId: string;
  name: string;
  switchedAt: string | null;
};

// Newest switch first. Customers with no known date go last, by name.
export function sortNewestFirst<T extends { name: string; switchedAt: string | null }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    if (a.switchedAt && b.switchedAt) {
      if (a.switchedAt !== b.switchedAt) return a.switchedAt < b.switchedAt ? 1 : -1;
      return a.name.localeCompare(b.name);
    }
    if (a.switchedAt) return -1;
    if (b.switchedAt) return 1;
    return a.name.localeCompare(b.name);
  });
}

// The to-do list: everyone native whose Jobber billing is not yet marked off.
export function buildTodoList<T extends { jobberClientId: string; name: string; switchedAt: string | null }>(
  nativeRows: T[],
  doneIds: Set<string>
): T[] {
  return sortNewestFirst(nativeRows.filter((row) => !doneIds.has(row.jobberClientId)));
}

// Ids of the chosen customer and everyone below them in a newest-first list
// (that is, switched at or before them). Used by "this one and all older are
// done" so a backlog that was already handled can be cleared in one click.
export function idsFromHereDown(sortedTodo: { jobberClientId: string }[], jobberClientId: string): string[] {
  const index = sortedTodo.findIndex((row) => row.jobberClientId === jobberClientId);
  if (index === -1) return [];
  return sortedTodo.slice(index).map((row) => row.jobberClientId);
}

// Picks the best "switched on" date: the migration invite that completed,
// else when their payment method was last saved.
export function pickSwitchedAt(inviteSwitchedAt: string | null, paymentMethodUpdatedAt: string | null): string | null {
  return inviteSwitchedAt ?? paymentMethodUpdatedAt ?? null;
}
