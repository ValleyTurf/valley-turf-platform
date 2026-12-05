// Which equipment shows as a checkbox on the My Day card. Matched loosely on
// the name (not an exact string) so "Yellow Turf Vacuum", "Turf Vacuum" and
// "Vacuum" all count as the vacuum, whatever it is called in Equipment.
export const QUICK_ENTRY_EQUIPMENT_PATTERNS = ["blower", "power broom", "vacuum"];

export function matchQuickEntryEquipment<T extends { id: string; name: string }>(rows: T[]): T[] {
  const matched: T[] = [];

  for (const pattern of QUICK_ENTRY_EQUIPMENT_PATTERNS) {
    const lower = (row: T) => row.name.trim().toLowerCase();
    const found = rows.find((row) => lower(row) === pattern) ?? rows.find((row) => lower(row).includes(pattern));

    if (found && !matched.includes(found)) matched.push(found);
  }

  return matched;
}

// Checkbox field name for one piece of equipment (by id, so the name never
// has to match the form and the server by spelling).
export function quickEquipmentFieldName(equipmentId: string): string {
  return `equip_${equipmentId}`;
}
