import assert from "node:assert/strict";
import test from "node:test";
import { split, simplify } from "../src/money.js";
const parts = [
  { uid: "c", value: 1 },
  { uid: "b", value: 1 },
  { uid: "a", value: 1 },
];
test("equal remainder is deterministic", () => {
  assert.deepEqual(split(100, { method: "equal", parts }), [
    { uid: "a", amount: 34 },
    { uid: "b", amount: 33 },
    { uid: "c", amount: 33 },
  ]);
});
test("reject duplicates and inconsistent totals", () => {
  for (const method of ["percent", "exact"] as const) assert.throws(() => split(100, { method, parts }));
  assert.throws(() => split(100, { method: "equal", parts: [...parts, ...parts] }));
});
test("large products and tiny amounts conserve every paise", () => {
  for (const total of [1, 2, 37, 99999999999])
    for (const method of ["percent", "shares", "exact"] as const) {
      const a = method === "percent" ? 3300 : method === "exact" ? 1 : 99999999999;
      const b = method === "percent" ? 6700 : method === "exact" ? total - 1 : 99999999989;
      const rows = split(total, {
        method,
        parts: [
          { uid: "a", value: a },
          { uid: "b", value: b },
        ],
      });
      assert.equal(
        rows.reduce((n, r) => n + r.amount, 0),
        total,
      );
      if (method === "exact") assert.equal(rows.find((r) => r.uid === "a")?.amount, 1);
    }
});
test("simplification preserves all net balances", () => {
  const input = [
    { uid: "a", net: -100 },
    { uid: "b", net: 120 },
    { uid: "c", net: -70 },
    { uid: "d", net: 50 },
  ];
  const result = simplify(input);
  for (const row of input)
    assert.equal(
      result.reduce((n, t) => n + (row.uid === t.from ? -t.amount : row.uid === t.to ? t.amount : 0), 0),
      row.net,
    );
});
test("extras come out before the equal division", () => {
  const parts = [
    { uid: "b", value: 200 },
    { uid: "a", value: 0 },
  ];
  assert.deepEqual(split(501, { method: "adjustment", parts }), [
    { uid: "a", amount: 151 },
    { uid: "b", amount: 350 },
  ]);
  assert.throws(() => split(100, { method: "adjustment", parts }));
});
