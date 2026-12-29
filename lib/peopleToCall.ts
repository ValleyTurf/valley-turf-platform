// Someone the dial pad can call (lib/callActions.ts finds them).
export type PersonToCall = {
  clientId: string;
  contactId: string | null;
  name: string;
  phone: string;
  note: string;
};
