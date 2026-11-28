// Twilio posts here a little after a voicemail is left, once it has
// transcribed the recording (the transcribeCallback on <Record>, see
// lib/voicemailLogic.ts). Saves the text so it shows under the voicemail.
// Signature verified like the other Twilio webhooks.
import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { verifyTwilioSignature } from "@/lib/twilioSignature";
import { isValidRecordingSid } from "@/lib/voicemailLogic";
import { cleanTranscript, shouldStoreTranscript } from "@/lib/voicemailTranscriptLogic";
import { saveVoicemailTranscript } from "@/lib/voicemailTranscripts";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const authToken = process.env.TWILIO_AUTH_TOKEN;

  if (!authToken) {
    return NextResponse.json({ error: "Webhook not configured." }, { status: 500 });
  }

  const signature = request.headers.get("x-twilio-signature");

  if (!signature) {
    return NextResponse.json({ error: "Missing signature header." }, { status: 400 });
  }

  const rawBody = await request.text();
  const params = Object.fromEntries(new URLSearchParams(rawBody));

  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
  const protocol = host?.includes("localhost") ? "http" : "https";
  const fullUrl = `${protocol}://${host}/api/webhooks/twilio-voicemail-transcript`;

  if (!verifyTwilioSignature(authToken, fullUrl, params, signature)) {
    console.error("Rejected Twilio transcript webhook: signature verification failed.");
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  const recordingSid = params.RecordingSid;

  if (
    isValidRecordingSid(recordingSid) &&
    shouldStoreTranscript(params.TranscriptionStatus, params.TranscriptionText)
  ) {
    await saveVoicemailTranscript(recordingSid, cleanTranscript(params.TranscriptionText));
  }

  return new NextResponse(null, { status: 204 });
}
