// What the "payment received" phone notification says. Shared by the real
// alert (lib/stripeWebhookProcessor.ts) and the sample on Account >
// Notifications so the sample always matches.
export function paymentPushContent(params: {
  customerName: string | null;
  amount: number;
  tipAmount: number;
  viaAutopay: boolean;
  invoiceNumber: string;
}): { title: string; body: string } {
  const tipOnly = params.tipAmount > 0 && params.tipAmount >= params.amount;
  const amountLine = tipOnly
    ? `Tip: $${params.amount.toFixed(2)}`
    : `Total paid: $${params.amount.toFixed(2)}${params.viaAutopay ? " (autopay)" : ""}`;
  const tipLine = !tipOnly && params.tipAmount > 0 ? `Includes a $${params.tipAmount.toFixed(2)} tip` : null;

  return {
    // Just the name, so it isn't cut off; the body says it's a payment.
    title: params.customerName ?? "Customer",
    body: [amountLine, tipLine, `Invoice ${params.invoiceNumber}`].filter(Boolean).join("\n"),
  };
}
