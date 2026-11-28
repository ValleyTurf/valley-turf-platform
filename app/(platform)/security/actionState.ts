// Not a "use server" file, so it can export a plain object (see the same
// note in app/(platform)/team/actionState.ts).
export type SecurityActionState = {
  error: string | null;
  notice?: string;
  // Shown exactly once, right after setup or regeneration.
  recoveryCodes?: string[];
};

export const initialSecurityState: SecurityActionState = { error: null };
