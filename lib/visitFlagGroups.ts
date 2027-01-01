// "Needs attention" on the customer page: one line for each kind of problem,
// however many visits have it, instead of one line a visit.
export type FlaggedVisit = { visitId: string; startAt: string | null; flags: string[] };
export type FlagGroup<V extends FlaggedVisit> = { flag: string; visits: V[] };

export function groupVisitFlags<V extends FlaggedVisit>(visits: V[]): FlagGroup<V>[] {
  const groups = new Map<string, V[]>();
  for (const visit of visits) {
    for (const flag of visit.flags) groups.set(flag, [...(groups.get(flag) ?? []), visit]);
  }
  return [...groups].map(([flag, flagged]) => ({
    flag,
    visits: flagged.sort((a, b) => (b.startAt ?? "").localeCompare(a.startAt ?? "")),
  }));
}
