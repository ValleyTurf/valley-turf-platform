export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

// Data Backup: the weekly backup, its Google Drive copy, and a download.
// Admin only (lib/permissionRules.ts).
import { Badge, buttonClass, Card, PageHeader, PageShell } from "@/app/components/ui";
import { latestStoredBackup } from "@/lib/backup";
import { loadDriveStatus } from "@/lib/driveBackup";
import { loadFileTotals } from "@/lib/fileCopy";
import { fileSize } from "@/lib/fileCopyLogic";
import { formatDateOnly } from "@/lib/format";
import { googleOAuthConfigured } from "@/lib/googleOAuth";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import BackupNow from "./BackupNow";
import CopyFiles from "./CopyFiles";

type PageProps = { searchParams: Promise<{ google?: string; msg?: string }> };

const FLASH: Record<string, string> = {
  connected: "Google Drive is connected. Click Back up now to send the first copy.",
  disconnected: "Google Drive is disconnected. The copies already there stay put.",
  not_configured: "Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in Vercel first, then redeploy.",
  admin_only: "Only an admin can connect Google.",
};

const day = (iso: string | null) => formatDateOnly(toPhoenixDateString(iso) ?? "");

export default async function BackupPage({ searchParams }: PageProps) {
  const [params, latest, drive, files] = await Promise.all([
    searchParams,
    latestStoredBackup(),
    loadDriveStatus(),
    loadFileTotals(),
  ]);
  const flash =
    params.google === "error" ? `Couldn't connect: ${params.msg ?? "unknown error"}` : FLASH[params.google ?? ""];

  return (
    <PageShell maxWidth="max-w-3xl">
      <PageHeader kicker="Settings" title="Data Backup" />

      {flash && (
        <p
          className={`rounded-xl px-4 py-3 text-sm font-semibold ${
            params.google === "connected" ? "bg-[#eef4ee] text-[#174734]" : "bg-[#faf4e3] text-[#9c7a20]"
          }`}
        >
          {flash}
        </p>
      )}

      <Card title="Backup" icon="save">
        <p className="text-sm">
          {latest ? `Last one: ${day(latest.createdAt)}.` : "None yet."} Runs every Sunday.
        </p>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <BackupNow />
          <a href="/api/backup/export" className={buttonClass("secondary")}>
            Download
          </a>
        </div>
      </Card>

      <Card
        title="Google Drive copy"
        actions={
          drive.state === "ok" ? (
            <Badge tone="good">Connected</Badge>
          ) : drive.state === "error" ? (
            <Badge tone="bad">Not working</Badge>
          ) : undefined
        }
      >
        {drive.state === "off" && (
          <>
            <p className="text-sm">
              Keeps the newest 26 backups in a folder in your own Google Drive. The CRM can only see files it put there.
            </p>
            {googleOAuthConfigured() ? (
              <a href="/api/google/connect?for=google_drive" className={`${buttonClass("primary")} mt-4`}>
                Connect Google Drive
              </a>
            ) : (
              <p className="mt-3 text-sm text-[#9c7a20]">{FLASH.not_configured}</p>
            )}
          </>
        )}

        {drive.state === "error" && (
          <>
            <p className="text-sm font-semibold text-red-700">{drive.error}</p>
            <a href="/api/google/connect?for=google_drive" className={`${buttonClass("primary")} mt-4`}>
              Connect again
            </a>
          </>
        )}

        {drive.state === "ok" && (
          <>
            <p className="text-sm">
              {drive.files.length > 0
                ? `${drive.files.length} in Drive, newest ${day(drive.files[0].createdTime)}.`
                : "Nothing in Drive yet."}
              {drive.email ? ` Goes to ${drive.email}.` : ""}
            </p>
            {drive.folderUrl && (
              <a href={drive.folderUrl} target="_blank" rel="noreferrer" className={`${buttonClass("secondary")} mt-4`}>
                Open folder
              </a>
            )}
          </>
        )}

        {drive.state !== "off" && (
          <form action="/api/google/disconnect?for=google_drive" method="post" className="mt-4">
            <button className="text-xs font-semibold text-[#6b705c] underline hover:text-[#174734]">
              Disconnect Google Drive
            </button>
          </form>
        )}
      </Card>

      {files && (
        <Card title="Photos and documents" icon="image">
          <p className="text-sm">
            {(files.files - files.waiting).toLocaleString("en-US")} of {files.files.toLocaleString("en-US")} are in Google Drive
            {files.waiting > 0 ? `, ${fileSize(files.waitingBytes)} to go` : ""}. New ones are copied every night.
          </p>
          {drive.state === "ok" && drive.room !== null && files.waitingBytes > drive.room && (
            <p className="mt-2 text-sm font-semibold text-red-700">
              Not enough room: {fileSize(drive.room)} can be used in that Google account, after leaving 1 GB for email.
            </p>
          )}
          {drive.state === "ok" && <CopyFiles waiting={files.waiting} />}
        </Card>
      )}
    </PageShell>
  );
}
