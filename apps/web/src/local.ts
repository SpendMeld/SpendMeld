import { z } from "zod";
import { split, simplify, id, amount, category, methods, label } from "../../api/src/money";
import { entryInput, walletInput, transferInput, day, period } from "../../api/src/contracts";
import { create, current, commit, seal, unlock } from "./vault";
import { nextDue, currency } from "./finance";
import type { Personal, User } from "./core";
import { saveFile } from "./native";

const record = z.object({
  id,
  requestId: id,
  title: label,
  category,
  day,
  kind: z.enum(["income", "expense", "settlement"]),
  amount,
  payer: id,
  group: id.optional(),
  wallet: id.optional(),
  subcategory: z.string().max(40),
  tags: z.string().max(100),
  note: z.string().max(240),
  state: z.enum(["posted", "void"]),
  method: z.string().max(12),
  contributions: z
    .array(z.object({ uid: id, amount }))
    .max(100)
    .optional(),
  parts: z.array(z.object({ uid: id, amount: z.int().nonnegative() })).max(100),
});
const budget = z.object({ month: period, category, amount: amount.or(z.literal(0)) });
const structure = z.object({
  user: z.object({ id, name: label, email: z.literal("") }),
  wallets: z.array(walletInput.extend({ id })),

  groups: z.array(
    z.object({
      id,
      name: label,
      default_method: z.enum(methods).optional(),
      members: z.array(z.object({ uid: id, name: label })).max(100),
    }),
  ),
  entries: z.array(record),
  templates: z.array(id),
  budgets: z.array(budget),
  rules: z.array(z.object({ source: id, due: day })),
});
// Transfer records include a storage ID alongside the validated input fields.
const sheet = structure.extend({
  transfers: z.array(
    z.object({ id, requestId: id, day, amount, src: id, dst: id }).refine((m) => m.src !== m.dst),
  ),
});
type Book = z.infer<typeof sheet>;
const bookSchema = sheet.extend({
  sync: z.string().optional(),
  ledgers: z.record(z.string().regex(/^[A-Z]{3}$/), sheet).default({}),
});
type All = z.infer<typeof bookSchema>;
function subset(state: All, code: string): Book {
  if (code === "INR") return state;
  state.ledgers[code] ??= {
    user: state.user,
    groups: [],
    entries: [],
    wallets: [],
    transfers: [],
    templates: [],
    budgets: [],
    rules: [],
  };
  return state.ledgers[code];
}
type Row = z.infer<typeof record>;
type Vault = Awaited<ReturnType<typeof create<All>>>;
const uid = () => crypto.randomUUID();
const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
let vault: Vault | undefined;
let generation = 0;
let queue: Promise<unknown> = Promise.resolve();
const validate = (s: unknown) => bookSchema.parse(s);
export async function exists() {
  return Boolean(await current());
}
function due(book: Book) {
  let changed = false;
  const date = today();
  for (const rule of book.rules) {
    const source = book.entries.find((e) => e.id === rule.source);
    if (!source) throw Error("Missing recurring transaction");
    while (rule.due <= date) {
      book.entries.unshift({ ...source, id: uid(), requestId: uid(), state: "posted", day: rule.due });
      rule.due = nextDue(rule.due, Number(source.day.slice(-2)));
      changed = true;
    }
  }
  return changed;
}
export async function enter(pass: string, name?: string, file?: File): Promise<User> {
  const original = await current();
  if ((name || file) && original) throw Error("This device already has a vault. Unlock it first.");
  if (file && file.size > 50 * 1024 * 1024) throw Error("Backup exceeds 50 MB.");
  const loaded = name
    ? await create<All>(pass, {
        user: { id: uid(), name: label.max(40).parse(name), email: "" },
        ledgers: {},
        groups: [],
        entries: [],
        wallets: [],
        transfers: [],
        templates: [],
        budgets: [],
        rules: [],
      })
    : await unlock(pass, file ? JSON.parse(await file.text()) : original, validate);
  if (file && loaded.state.sync) throw Error("Restore a personal export without device keys.");
  const changed = [loaded.state, ...Object.values(loaded.state.ledgers)].map(due).some(Boolean);
  const next = changed ? await seal(loaded.state, loaded.key, loaded.box.salt) : loaded;
  if (!original || changed) await commit(original?.iv, next.box);
  vault = next;
  generation++;
  return next.state.user;
}
export function lock() {
  generation++;
  vault = undefined;
  window.dispatchEvent(new Event("signedout"));
}
export function groupSnapshot() {
  if (!vault) throw Error("Unlock first.");
  return vault.state.sync;
}
export function saveGroupSnapshot(sync: string) {
  const start = generation;
  const task = queue.then(async () => {
    const open = vault;
    if (!open || start !== generation) throw Error("Vault locked");
    const next = await seal({ ...open.state, sync }, open.key, open.box.salt);
    if (start !== generation) throw Error("Vault locked");
    await commit(open.box.iv, next.box);
    if (start === generation) vault = next;
  });
  queue = task.catch(() => {});
  return task;
}
export async function backup() {
  if (!vault) throw Error("Unlock first.");
  const personal = { ...vault.state };
  delete personal.sync;
  const output = vault.state.sync ? (await seal(personal, vault.key, vault.box.salt)).box : vault.box;
  await saveFile(
    new TextEncoder().encode(JSON.stringify(output)),
    `SpendMeld-${today()}.outlay`,
    "application/octet-stream",
  );
}
export async function erase(pass: string) {
  const open = vault;
  if (!open) return;
  await unlock(pass, open.box, validate);
  await commit(open.box.iv);
  const slot = `cards::${open.state.user.id}`;
  const cards = await current(slot);
  if (cards) await commit(cards.iv, undefined, slot);
  lock();
}
function groupFor(book: Book, gid?: string) {
  const g = book.groups.find((g) => g.id === gid);
  if (!g) throw Error("Group unavailable");
  return g;
}
function balances(book: Book, gid: string) {
  const members = groupFor(book, gid).members.map((m) => ({ ...m, net: 0, removed: false }));
  for (const e of book.entries) {
    if (e.group !== gid || e.state !== "posted") continue;
    for (const m of members) {
      m.net += e.contributions
        ? (e.contributions.find((c) => c.uid === m.uid)?.amount ?? 0)
        : e.payer === m.uid
          ? e.amount
          : 0;
      m.net -= e.parts.find((p) => p.uid === m.uid)?.amount ?? 0;
    }
  }
  return members;
}
function personal(b: Book) {
  const result: Personal[] = [];
  for (const e of b.entries) {
    if (e.state !== "posted" || e.kind === "settlement") continue;
    const share = e.group ? e.parts.find((p) => p.uid === b.user.id)?.amount : e.amount;
    if (share)
      result.push({
        ...e,
        amount: share,
        gid: e.group ?? null,
        circle: b.groups.find((g) => g.id === e.group)?.name ?? null,
        account: b.wallets.find((w) => w.id === e.wallet)?.name ?? null,
      });
  }
  return result.sort((a, b) => b.day.localeCompare(a.day));
}
function read(b: Book, url: URL) {
  const path = url.pathname,
    q = url.searchParams,
    offset = Number(q.get("offset") || 0);
  if (path === "/me") return b.user;
  if (path === "/wallets")
    return b.wallets.map((w) => ({
      ...w,
      balance:
        w.opening +
        b.entries
          .filter((e) => e.wallet === w.id && e.state === "posted")
          .reduce((sum, e) => sum + (e.kind === "income" ? e.amount : -e.amount), 0) +
        b.transfers.reduce(
          (sum, t) => sum + (t.src === w.id ? -t.amount : t.dst === w.id ? t.amount : 0),
          0,
        ),
    }));
  if (path === "/templates") return b.entries.filter((e) => b.templates.includes(e.id));
  if (path === "/groups")
    return b.groups.map((g) => ({
      id: g.id,
      name: g.name,
      owner: b.user.id,
      default_method: g.default_method,
      size: g.members.length,
      net: balances(b, g.id).find((m) => m.uid === b.user.id)?.net ?? 0,
    }));
  if (path.startsWith("/groups/")) {
    const gid = path.split("/")[2],
      members = balances(b, gid);
    const all = b.entries.filter((e) => e.group === gid);
    return {
      members,
      entries: all.slice(offset, offset + 50),
      more: all.length > offset + 50,
      transfers: simplify(members),
    };
  }
  if (path === "/schedules")
    return b.rules.map((r) => ({ ...b.entries.find((e) => e.id === r.source), ...r }));
  if (path === "/statement") {
    const key = period.parse(q.get("period"));
    return {
      entries: personal(b).filter((e) => e.day.startsWith(key)),
      budgets: b.budgets.filter((e) => e.month.startsWith(key)),
      transfers: b.transfers
        .filter((t) => t.day.startsWith(key))
        .map((t) => ({
          ...t,
          sender: b.wallets.find((w) => w.id === t.src)?.name,
          receiver: b.wallets.find((w) => w.id === t.dst)?.name,
        })),
    };
  }
  throw Error("Unknown local view");
}
function write(b: Book, path: string, body: unknown, method: string) {
  const [, entity, key, action] = path.split("/");
  const available = (wallet: string) => b.wallets.some((w) => w.id === wallet);
  const unique = (requestId: string) => {
    if (
      b.entries.some((e) => e.requestId === requestId) ||
      b.transfers.some((e) => e.requestId === requestId)
    )
      throw Error("Already recorded.");
  };
  const me = b.user.id;
  if (method === "DELETE") {
    if (entity === "schedules") b.rules = b.rules.filter((r) => r.source !== key);
    else if (entity === "templates") b.templates = b.templates.filter((s) => s !== key);
    else if (entity === "transfers") b.transfers = b.transfers.filter((t) => t.id !== key);
    else if (entity === "entries") {
      const entry = b.entries.find((e) => e.id === key);
      if (!entry) throw Error("Entry unavailable");
      entry.state = "void";
    } else throw Error("Unsupported operation");
    return { ok: true };
  }
  if (path === "/wallets") {
    const data = walletInput.parse(body);
    if (b.wallets.some((w) => w.name.toLowerCase() === data.name.toLowerCase()))
      throw Error("Account name in use");
    const w = { ...data, id: uid() };
    b.wallets.push(w);
    return w;
  }
  if (path === "/transfers") {
    const t = transferInput.parse(body);
    unique(t.requestId);
    if (!available(t.src) || !available(t.dst)) throw Error("Choose two accounts");
    const row = { ...t, id: uid() };
    b.transfers.unshift(row);
    return row;
  }
  if (path === "/templates") {
    const { source } = z.object({ source: id }).parse(body);
    if (!b.entries.some((e) => e.id === source && !e.group)) throw Error("Personal entries only");
    if (!b.templates.includes(source)) b.templates.push(source);
    return { source };
  }
  if (path === "/budgets") {
    const v = budget.parse(body);
    b.budgets = b.budgets.filter((r) => r.category !== v.category || r.month !== v.month);
    if (v.amount) b.budgets.push(v);
    return { ok: true };
  }
  if (path === "/groups") {
    const { name, method } = z
      .object({ name: label, method: z.enum(methods).default("equal") })
      .parse(body);
    const g = { id: uid(), name, default_method: method, members: [{ uid: me, name: b.user.name }] };
    b.groups.unshift(g);
    return g;
  }
  if (entity === "groups" && action === "member") {
    const group = groupFor(b, key),
      { name } = z.object({ name: label.max(40) }).parse(body);
    if (
      group.members.length >= 100 ||
      group.members.some((m) => m.name.toLowerCase() === name.toLowerCase())
    )
      throw Error("Choose a unique name. Maximum 100 participants.");
    group.members.push({ uid: uid(), name });
    return { ok: true };
  }
  if (entity === "groups" && action === "pay") {
    const payment = z.object({ from: id, to: id, amount, requestId: id }).parse(body);
    unique(payment.requestId);
    const members = balances(b, key),
      net = (i: string) => members.find((m) => m.uid === i)?.net ?? 0;
    if (-net(payment.from) < payment.amount || net(payment.to) < payment.amount)
      throw Error("Payment exceeds the balance");
    b.entries.unshift({
      id: uid(),
      requestId: payment.requestId,
      group: key,
      payer: payment.from,
      title: "Settlement",
      amount: payment.amount,
      kind: "settlement",
      day: today(),
      category: "Other",
      method: "exact",
      state: "posted",
      parts: [{ uid: payment.to, amount: payment.amount }],
      tags: "",
      note: "",
      subcategory: "",
    });
    return { ok: true };
  }
  if (path === "/entries") {
    const { payer, ...base } = z.object({ payer: id.optional() }).passthrough().parse(body);
    const data = entryInput.parse(base);
    unique(data.requestId);
    if (data.wallet && !available(data.wallet)) throw Error("Account unavailable");
    const parts = data.split ? split(data.amount, data.split) : [];
    if (data.group) {
      const members = groupFor(b, data.group).members;
      for (const person of [
        payer ?? me,
        ...parts.map((p) => p.uid),
        ...(data.contributions ?? []).map((p) => p.uid),
      ])
        if (!members.some((m) => m.uid === person)) throw Error("Unknown participant");
    }
    const row: Row = {
      ...data,
      id: uid(),
      state: "posted",
      payer: data.contributions?.[0].uid ?? (data.group ? (payer ?? me) : me),
      method: data.split?.method ?? "exact",
      parts,
    };
    if (data.monthly) {
      if (data.day.slice(0, 7) < today().slice(0, 7))
        throw Error("Start monthly entries this month or later");
      b.rules.push({ source: row.id, due: nextDue(row.day, +row.day.slice(-2)) });
    }
    b.entries.unshift(row);
    return row;
  }
  throw Error("Unsupported offline operation");
}
export async function localRequest<T>(path: string, body: unknown, method: string): Promise<T> {
  const start = generation,
    code = currency;
  const task = queue.then(async () => {
    const open = vault;
    if (!open || start !== generation) throw Error("Vault locked");
    const url = new URL(path, "https://localhost");
    if (method === "GET" && !subset(open.state, code).rules.some((r) => r.due <= today()))
      return read(subset(open.state, code), url) as T;
    const next = structuredClone(open.state);
    const active = subset(next, code);
    due(active);
    const result = method === "GET" ? read(active, url) : write(active, url.pathname, body, method);
    const updated = await seal(next, open.key, open.box.salt);
    if (start !== generation) throw Error("Vault locked");
    await commit(open.box.iv, updated.box);
    if (start === generation) vault = updated;
    return result as T;
  });
  queue = task.catch(() => {});
  try {
    return await task;
  } catch (e) {
    if (e instanceof z.ZodError) throw Error(`Check ${e.issues[0]?.path.join(".") || "the input"}`);
    throw e;
  }
}

export async function editVault(name?: string, password?: { current: string; next: string }) {
  const open = vault;
  if (!open) throw Error("Vault locked");
  const state = structuredClone(open.state);
  if (name) {
    const checked = label.max(40).parse(name);
    for (const book of [state, ...Object.values(state.ledgers)]) {
      book.user.name = checked;
      for (const group of book.groups)
        for (const member of group.members) if (member.uid === state.user.id) member.name = checked;
    }
  }
  if (password) await unlock(password.current, open.box, validate);
  const replacement = password
    ? await create(password.next, state)
    : await seal(state, open.key, open.box.salt);
  if (vault !== open) throw Error("Vault changed. Reopen it and retry.");
  await commit(open.box.iv, replacement.box);
  if (vault === open) {
    if (password) lock();
    else vault = replacement;
  }
}
