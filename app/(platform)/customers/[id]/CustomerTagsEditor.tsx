"use client";

// Tags on the customer page (migration 139): shown as colored chips, with
// x to remove and a box (with suggestions) to add. Saved right away.
import { useState, useTransition } from "react";
import { cleanTag, tagClass } from "@/lib/customerTagsLogic";
import { updateCustomerTags } from "./actions";

export default function CustomerTagsEditor({
  jobberClientId,
  initialTags,
  suggestions,
  canEdit,
}: {
  jobberClientId: string;
  initialTags: string[];
  suggestions: string[];
  canEdit: boolean;
}) {
  const [tags, setTags] = useState(initialTags);
  const [draft, setDraft] = useState("");
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function save(next: string[]) {
    const previous = tags;
    setTags(next);
    setError(null);
    startTransition(async () => {
      const result = await updateCustomerTags(jobberClientId, next);
      if (result.error) {
        setTags(previous);
        setError(result.error);
      } else {
        setTags(result.tags);
      }
    });
  }

  function add() {
    const tag = cleanTag(draft);
    setDraft("");
    if (!tag || tags.some((t) => t.toLowerCase() === tag.toLowerCase())) return;
    save([...tags, tag]);
  }

  const listId = `tag-suggestions-${jobberClientId}`;
  const unused = suggestions.filter((s) => !tags.some((t) => t.toLowerCase() === s.toLowerCase()));

  return (
    <>
      {tags.map((tag) => (
        <span key={tag} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${tagClass(tag)}`}>
          {tag}
          {canEdit && (
            <button
              type="button"
              onClick={() => save(tags.filter((t) => t !== tag))}
              disabled={isPending}
              aria-label={`Remove ${tag}`}
              className="leading-none opacity-70 hover:opacity-100"
            >
              &times;
            </button>
          )}
        </span>
      ))}

      {canEdit && !adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="rounded-full border border-[#d9d4c6] bg-white px-2.5 py-1 text-xs font-bold hover:border-[#174734]"
        >
          + Tag
        </button>
      )}

      {canEdit && adding && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            add();
            setAdding(false);
          }}
          className="inline-flex items-center gap-1"
        >
          <input
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            list={listId}
            placeholder="Dog in yard, HOA..."
            maxLength={30}
            className="w-44 rounded-full border border-[#d9d4c6] bg-white px-3 py-1 text-xs outline-none focus:border-[#d4af37]"
          />
          <datalist id={listId}>
            {unused.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <button
            type="submit"
            disabled={isPending || !draft.trim()}
            className="rounded-full bg-[#174734] px-2.5 py-1 text-xs font-bold text-white disabled:opacity-40"
          >
            Add
          </button>
        </form>
      )}
      {error && <p className="w-full text-xs font-semibold text-red-600">{error}</p>}
    </>
  );
}
