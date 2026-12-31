// Goes to Messages, where it waits for a reply like any text would.
import { askQuoteQuestion } from "./actions";

export default function AskQuestion({
  token,
  asked,
  phone,
  phoneLink,
}: {
  token: string;
  asked: boolean;
  phone: string;
  phoneLink: string;
}) {
  return (
    <div id="question" className="rounded-xl border border-[#d8d3c6] bg-white p-4">
      {asked ? (
        <p className="text-center text-sm font-semibold text-green-800">Thanks! We got your question and will get back to you soon.</p>
      ) : (
        <details open>
          <summary className="cursor-pointer text-center text-base font-bold">Ask a Question</summary>
          <form action={askQuoteQuestion.bind(null, token)} className="mt-3 space-y-2">
            <label htmlFor="question-text" className="sr-only">
              Your question
            </label>
            <textarea
              id="question-text"
              name="question"
              rows={3}
              required
              maxLength={1000}
              placeholder="What would you like to know?"
              className="w-full rounded-lg border border-[#d9d4c6] px-3 py-2 text-base outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
            />
            <button
              type="submit"
              className="w-full rounded-xl border border-[#174734] px-4 py-3 text-sm font-bold transition hover:bg-[#174734] hover:text-white"
            >
              Send Question
            </button>
          </form>
        </details>
      )}
      <p className="mt-2 text-center text-sm text-[#6b705c]">
        Or call or text{" "}
        <a href={`tel:${phoneLink}`} className="font-semibold text-[#174734] underline">
          {phone}
        </a>
      </p>
    </div>
  );
}
