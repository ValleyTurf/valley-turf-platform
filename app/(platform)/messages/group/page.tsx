// Text a Group: one message, each person gets their own (Ryan, 2027-01-02).
import { loadGroupPeople } from "@/lib/groupText";
import { phoenixToday } from "@/lib/phoenixDate";
import { supabaseServer } from "@/lib/supabase-server";
import type { SavedReply } from "../SavedReplies";
import GroupText from "./GroupText";

export default async function TextGroupPage() {
  const [people, replies] = await Promise.all([
    loadGroupPeople(),
    supabaseServer.from("saved_replies").select("id, title, body").order("created_at", { ascending: true }),
  ]);
  return <GroupText people={people} savedReplies={(replies.data ?? []) as SavedReply[]} today={phoenixToday()} />;
}
