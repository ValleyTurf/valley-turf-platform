import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";
import { buttonClass, Card, EmptyState } from "@/app/components/ui";
import { DOCUMENTS_BUCKET, listDocuments } from "@/lib/booksDocuments";
import { fileSizeLabel } from "@/lib/booksDocumentsLogic";
import { formatDateOnly } from "@/lib/format";
import { toPhoenixDateString } from "@/lib/phoenixDate";
import DocumentUpload from "./DocumentUpload";
import { removeDocument } from "./documentActions";

// The business started in 2023.
const FIRST_DOCUMENT_YEAR = 2023;

export default async function DocumentsTab({ thisYear, defaultYear }: { thisYear: number; defaultYear: number }) {
  const documents = await listDocuments();
  if (!documents) return <EmptyState icon="file-text" title="Run migration 156 in Supabase first" />;

  const years = Array.from({ length: thisYear - FIRST_DOCUMENT_YEAR + 1 }, (_, i) => thisYear - i);
  const groups = [...new Set(documents.map((d) => d.year))];

  return (
    <>
      <Card title="Add documents">
        <DocumentUpload years={years} defaultYear={defaultYear} bucket={DOCUMENTS_BUCKET} />
      </Card>

      {documents.length === 0 && <EmptyState icon="file-text" title="No documents yet" />}

      {groups.map((year) => (
        <Card key={year} title={String(year)} padded={false}>
          <ul className="divide-y divide-[#f0ece2]">
            {documents
              .filter((d) => d.year === year)
              .map((d) => (
                <li key={d.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <a
                      href={`/revenue/year-end/document/${d.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="break-words text-sm font-semibold underline decoration-[#d4af37] decoration-2 underline-offset-2"
                    >
                      {d.name}
                    </a>
                    <p className="text-xs text-[#6b705c]">
                      {fileSizeLabel(d.sizeBytes)} · Added {formatDateOnly(toPhoenixDateString(d.createdAt) ?? "")}
                      {d.uploadedByName ? ` by ${d.uploadedByName}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <a href={`/revenue/year-end/document/${d.id}?download=1`} className={buttonClass("secondary", "sm")}>
                      Download
                    </a>
                    <form action={removeDocument.bind(null, d.id)}>
                      <ConfirmSubmitButton
                        confirmMessage={`Delete ${d.name}? This can't be undone.`}
                        className={buttonClass("ghost", "sm")}
                      >
                        Delete
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </>
  );
}
