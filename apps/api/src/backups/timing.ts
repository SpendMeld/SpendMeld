import { z } from "zod";

export const policy = z.strictObject({
  enabled: z.boolean(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  timezone: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }),
  weekday: z.number().int().min(0).max(6).nullable(),
});
export type Policy = z.infer<typeof policy>;
export function expression(item: Policy) {
  return [Number(item.time.slice(3)), Number(item.time.slice(0, 2)), "*", "*", item.weekday ?? "*"].join(
    " ",
  );
}
function localMinute(instant: Date, timezone: string) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(fmt.formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    date: [parts.year, parts.month, parts.day].join("-"),
    time: [parts.hour, parts.minute].join(":"),
  };
}
// Catch up on this local date after a restart. Never backfill a slot from
// before the operator saved the schedule. A repeated DST hour has one date key.
export function dueDate(item: Policy, now: Date, changed: Date) {
  if (!item.enabled || now < changed) return null;
  const slot = localMinute(now, item.timezone);
  if (slot.time < item.time) return null;
  if (item.weekday !== null && new Date(slot.date).getUTCDay() !== item.weekday) return null;
  const saved = localMinute(changed, item.timezone);
  if (saved.date === slot.date && saved.time > item.time) return null;
  return slot.date;
}
