// Parse locally. Only the editable transaction fields enter the form.
export function bankAlert(input: string) {
  if (input.length > 800) return;
  const text = input.trim().replace(/\s+/g, " ");
  if (
    /\b(otp|password|pin|verification|cvv|one.time|failed|declined|unsuccessful|reversed|refund\w*|pending|due|scheduled|requested|will be|not|limit|reward\w*)\b/i.test(
      text,
    )
  )
    return;
  const debit = /\b(debited|spent|paid|withdrawn)\b/i.test(text);
  const credit = /\bcredited\b/i.test(text);
  if (debit === credit) return;
  const transaction = text.split(/\b(?:avl|available|balance|bal)\b/i)[0];
  const amounts = [
    ...transaction.matchAll(
      /(?:₹|\bINR|\bRs\.?)\s*((?:[0-9]{1,3}(?:,[0-9]{2,3})*,[0-9]{3}|[0-9]+)(?:\.[0-9]{1,2})?)(?!\d|[.,]\d)/gi,
    ),
  ];
  if (amounts.length !== 1) return;
  const amount = amounts[0][1].replaceAll(",", "");
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) return;
  const merchant =
    /\b(?:at|to|from|towards)\s+([a-z][\w &.-]{1,44}?)(?=\s+(?:via|on|ref|upi|using|for|txn|avl|at)\b|[.,;:/]|\s*$)/i
      .exec(transaction)?.[1]
      .trim();
  const category =
    credit && /salary/i.test(text)
      ? "Salary"
      : /zomato|swiggy/i.test(text)
        ? "Food"
        : /uber|ola cabs/i.test(text)
          ? "Transport"
          : /amazon|flipkart/i.test(text)
            ? "Shopping"
            : "Other";
  return {
    amount,
    title: merchant || (credit ? "Bank credit" : "Bank debit"),
    category,
    kind: credit ? "income" : "expense",
  };
}
