// The "update your card" message sent from the customer page when a
// saved card or bank account stops working (Ryan, 2026-12-17: Darcy
// Wearing's card declined and there was no way to send her the link,
// since the autopay link button only showed for customers with nothing
// saved). Pure so it can be tested.

export function updateCardMessage(params: {
  firstName: string;
  methodLabel: string | null;
  link: string;
  businessName: string;
  businessPhone: string | null;
}): { subject: string; text: string } {
  const method = params.methodLabel ? `the ${params.methodLabel} we have on file` : "the payment method we have on file";
  const call = params.businessPhone ? ` Questions? Call or text ${params.businessPhone}.` : "";

  return {
    subject: `Please update your payment method - ${params.businessName}`,
    text:
      `Hi ${params.firstName}, ${method} for your ${params.businessName} autopay didn't go through. ` +
      `You can update your card or add a bank account here: ${params.link} ` +
      `Any unpaid invoice will be paid once it's saved.${call} Thank you!`,
  };
}
