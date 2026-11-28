// Pure helpers for voicemail transcripts.

// Twilio's text arrives with stray whitespace/newlines; keep it readable.
export function cleanTranscript(raw: string | null | undefined): string {
  return (raw ?? "").replace(/\s+/g, " ").trim();
}

// Only a finished transcription with actual words is worth saving.
export function shouldStoreTranscript(
  status: string | null | undefined,
  text: string | null | undefined
): boolean {
  return status === "completed" && cleanTranscript(text).length > 0;
}
