"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { userWhoCan } from "@/lib/access";
import { emailCfoMemo, writeCfoMemo } from "@/lib/cfoMemo";

const MONTH_RE = /^\d{4}-\d{2}$/;

export async function writeMemoAction(formData: FormData): Promise<void> {
  const actor = await userWhoCan("profit_loss");
  if (!actor) throw new Error("Your login can't write the CFO memo.");

  const month = String(formData.get("month") ?? "");
  if (!MONTH_RE.test(month)) throw new Error("Pick a month.");

  const result = await writeCfoMemo(month, actor.name);
  revalidatePath("/revenue/cfo-memo");
  redirect(
    result.ok
      ? `/revenue/cfo-memo?month=${month}`
      : `/revenue/cfo-memo?month=${month}&error=${encodeURIComponent(result.error)}`
  );
}

export async function emailMemoAction(formData: FormData): Promise<void> {
  const actor = await userWhoCan("profit_loss");
  if (!actor) throw new Error("Your login can't email the CFO memo.");

  const month = String(formData.get("month") ?? "");
  if (!MONTH_RE.test(month)) throw new Error("Pick a month.");

  const result = await emailCfoMemo(month);
  revalidatePath("/revenue/cfo-memo");
  redirect(
    result.reason
      ? `/revenue/cfo-memo?month=${month}&error=${encodeURIComponent(result.reason)}`
      : `/revenue/cfo-memo?month=${month}&emailed=${result.sent}`
  );
}
