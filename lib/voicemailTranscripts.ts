// Reads and writes voicemail_transcripts (migration 126). Reads never
// throw: if the table does not exist yet (migration not run) or a query
// fails, voicemails simply show without a transcript.
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export async function loadVoicemailTranscripts(
  recordingSids: Array<string | null | undefined>
): Promise<Map<string, string>> {
  const sids = Array.from(new Set(recordingSids.filter((sid): sid is string => !!sid)));
  const transcripts = new Map<string, string>();

  if (sids.length === 0) return transcripts;

  const { data, error } = await supabaseServer
    .from("voicemail_transcripts")
    .select("recording_sid, transcript")
    .in("recording_sid", sids);

  if (error) return transcripts;

  for (const row of data ?? []) {
    transcripts.set(row.recording_sid as string, row.transcript as string);
  }

  return transcripts;
}

export async function saveVoicemailTranscript(recordingSid: string, transcript: string): Promise<void> {
  const { error } = await supabaseServer
    .from("voicemail_transcripts")
    .upsert({ recording_sid: recordingSid, transcript }, { onConflict: "recording_sid" });

  if (error) console.error("Failed to save voicemail transcript:", error.message);
}
