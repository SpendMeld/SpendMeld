import { useState } from "react";
import { z } from "zod";
import { currencySchema, day } from "../../api/src/contracts";
import { Form, minor, Modal, today } from "./core";
import { currency, scale } from "./finance";

const amount = z.int().min(0).max(99999999999);
export const planSchema = z.strictObject({
  currency: currencySchema,
  limit: amount.positive(),
  balance: amount,
  statement: day,
  due: day,
  emi: amount,
  count: z.int().min(0).max(600),
});
type Plan = z.infer<typeof planSchema>;

export function StatementTracker({
  plan,
  save,
  issuer,
}: {
  plan?: Plan;
  save: (p: Plan) => Promise<void>;
  issuer: string;
}) {
  const [editing, edit] = useState(false);
  const code = plan?.currency ?? currency;
  const unit = scale(code);
  const format = new Intl.NumberFormat(code === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency: code,
    minimumFractionDigits: 0,
  });
  const display = (n: number) => format.format(n / unit);
  const usage = plan ? (plan.balance / plan.limit) * 100 : 0;
  const status = !plan?.balance
    ? "Paid"
    : plan.due < today()
      ? "Overdue"
      : plan.due === today()
        ? "Due today"
        : "Upcoming";
  const due = new Date(`${today()}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + 20);
  const read = (d: FormData, key: string) => minor(String(d.get(key) || "0").trim(), unit);
  return (
    <div className="statement-tracker">
      {plan && (
        <>
          <div className="line wrap">
            <strong>{display(plan.balance)} outstanding</strong>
            <b className={status === "Overdue" ? "negative" : "positive"}>{status}</b>
          </div>
          <progress aria-label="Credit used" max={100} value={Math.min(100, usage)} />
          <p>
            {usage.toFixed(1)}% of {display(plan.limit)} used
          </p>
          <p>
            Statement {plan.statement} · Due {plan.due}
          </p>
          {plan.count > 0 && (
            <p>
              {plan.count} monthly EMIs of {display(plan.emi)} left
            </p>
          )}
        </>
      )}
      <button type="button" onClick={() => edit(true)}>
        {plan ? "Update statement" : "Track statement"}
      </button>
      {editing && (
        <Modal title="Statement tracker" close={() => edit(false)}>
          <p>
            {issuer} · {code}. Update after payments. Enter zero for a cleared balance. No payments are
            sent.
          </p>
          <Form
            action="Save statement"
            submit={async (d) => {
              const result = planSchema.safeParse({
                currency: code,
                limit: read(d, "limit"),
                balance: read(d, "balance"),
                statement: d.get("statement"),
                due: d.get("due"),
                emi: read(d, "emi"),
                count: Number(d.get("count")),
              });
              if (!result.success)
                throw Error("Check your credit limit, dates and remaining EMI count.");
              const p = result.data;
              if (p.statement > p.due) throw Error("Payment cannot be due before the statement.");
              if (Boolean(p.emi) !== Boolean(p.count))
                throw Error("Enter the EMI amount and remaining count together.");
              await save(p);
              edit(false);
            }}
          >
            <label>
              Credit limit
              <input
                name="limit"
                inputMode="decimal"
                required
                defaultValue={plan && plan.limit / unit}
              />
            </label>
            <label>
              Outstanding balance
              <input
                name="balance"
                inputMode="decimal"
                required
                defaultValue={plan && plan.balance / unit}
              />
            </label>
            <label>
              Statement date
              <input type="date" name="statement" required defaultValue={plan?.statement ?? today()} />
            </label>
            <label>
              Payment due
              <input
                type="date"
                name="due"
                required
                defaultValue={plan?.due ?? due.toISOString().slice(0, 10)}
              />
            </label>
            <label>
              Monthly EMI (optional)
              <input name="emi" inputMode="decimal" defaultValue={plan && plan.emi / unit} />
            </label>
            <label>
              EMIs remaining
              <input name="count" type="number" min={0} max={600} defaultValue={plan?.count} />
            </label>
          </Form>
        </Modal>
      )}
    </div>
  );
}
