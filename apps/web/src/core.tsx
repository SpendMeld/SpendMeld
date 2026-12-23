import { CapacitorHttp } from "@capacitor/core";
import { Mark } from "./logo";
import { offline, server, mobile, currency, factor } from "./finance";
import { localRequest } from "./local";
import { useEffect, useState, useRef, type ReactNode, type FormEvent } from "react";
import {
  Utensils,
  House,
  Train,
  ShoppingBag,
  HeartPulse,
  Plane,
  ReceiptText,
  Popcorn,
  Shapes,
  GraduationCap,
  Landmark,
  Gift,
  BriefcaseBusiness,
  Shield,
  PawPrint,
  X,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
export const icons = {
  Food: Utensils,
  Housing: House,
  Transport: Train,
  Shopping: ShoppingBag,
  Health: HeartPulse,
  Travel: Plane,
  Bills: ReceiptText,
  Entertainment: Popcorn,
  Education: GraduationCap,
  Salary: BriefcaseBusiness,
  Investments: Landmark,
  Gifts: Gift,
  Insurance: Shield,
  Pets: PawPrint,
  Other: Shapes,
};
export const categories = Object.keys(icons) as Category[];
export type Category = keyof typeof icons;
export type User = {
  id: string;
  name: string;
  email: string | null;
  google?: boolean;
  phone?: string | null;
  viaPhone?: boolean;
  canManageBackups?: boolean;
};
export type Group = {
  id: string;
  name: string;
  net: number;
  size: number;
  owner: string;
  archived?: boolean;
  default_method?: string;
};
export type Part = { uid: string; amount: number };
export type Entry = {
  id: string;
  day: string;
  kind: "income" | "expense" | "settlement";
  category: Category;
  title: string;
  amount: number;
};
export type Personal = Entry & {
  gid: string | null;
  circle: string | null;
  account?: string | null;
  wallet?: string | null;
  tags: string;
  note: string;
  subcategory: string;
};
export type Shared = Entry & {
  payer: string;
  contributions?: Part[];
  parts: Part[];
  state: string;
  method: string;
};
export type Member = { uid: string; name: string; net: number; removed: boolean };
export type Detail = {
  members: Member[];
  entries: Shared[];
  more: boolean;
  transfers: { from: string; to: string; amount: number }[];
};
export type Summary = {
  trend: { month: string; income: number; spent: number }[];
  categories: { category: Category; budget: number; spent: number }[];
};
export const money = (amount: number) =>
  (amount / factor()).toLocaleString(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: amount % factor() ? 2 : 0,
  });
export const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
export function minor(input: string, denominator = factor()) {
  if (denominator === 1) {
    if (!/^\d{1,11}$/.test(input)) throw Error("Enter whole units only.");
    return Number(input);
  }
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(input))
    throw Error("Use a positive amount with up to two decimal places.");
  const [whole, part = ""] = input.split(".");
  return Number(whole) * 100 + Number(part.padEnd(2, "0"));
}
let bearer = "";
window.addEventListener("signedout", () => {
  bearer = "";
});
async function nativeRequest<T>(path: string, body: unknown, method: string): Promise<T> {
  if (!navigator.onLine && !["localhost", "127.0.0.1"].includes(new URL(server).hostname))
    throw Error("Internet is required for your connected ledger. Reconnect and retry.");
  const result = await CapacitorHttp.request({
    url: `${server}/api${path}`,
    method,
    data: body,
    headers: {
      "Content-Type": "application/json",
      "X-Outlay": "native",
      "X-Currency": currency,
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    },
    disableRedirects: true,
    connectTimeout: 8000,
    readTimeout: 15000,
    responseType: "json",
  }).catch(() => {
    throw Error(
      "Cannot reach the server. Check your internet connection, address and HTTPS certificate.",
    );
  });
  if (result.status === 401 && bearer) window.dispatchEvent(new Event("signedout"));
  if (result.status < 200 || result.status >= 300 || typeof result.data !== "object" || !result.data)
    throw Error(result.data?.error || "Check your SpendMeld server address.");
  if (["/login", "/register", "/google/mobile", "/phone/verify"].includes(path)) {
    const { token, ...identity } = result.data;
    if (typeof token !== "string" || !token)
      throw Error("Update your SpendMeld server to support mobile sign-in.");
    bearer = token;
    return identity as T;
  }
  return result.data;
}

export async function api<T>(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<T> {
  if (offline) return localRequest<T>(path, body, method);
  if (mobile && !import.meta.env.DEV) return nativeRequest<T>(path, body, method);
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      "X-Currency": currency,
      ...(body ? { "Content-Type": "application/json", "X-Outlay": "1" } : {}),
    },
    body: JSON.stringify(body),
  });
  if (response.status === 401 && path !== "/login") window.dispatchEvent(new Event("signedout"));
  const data = await response.json().catch(() => {
    throw Error("Service unavailable. Retry shortly.");
  });
  if (!response.ok) throw Error(data.error || "Request failed");
  return data;
}
export function useRead<T>(path: string, version: number) {
  const [state, set] = useState<{ key: string; data?: T; error?: string }>({ key: "" });
  const key = `${path}#${version}`;
  useEffect(() => {
    let alive = true;
    if (path)
      api<T>(path)
        .then((data) => {
          if (alive) set({ key, data });
        })
        .catch((e) => {
          if (alive) set({ key, error: e.message });
        });
    return () => {
      alive = false;
    };
  }, [path, key]);
  return state.key === key ? state : { key };
}
export function Brand() {
  return (
    <div className="brand">
      <Mark />
      SpendMeld
    </div>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="line">
        <h2>{title}</h2>
        <button type="button" className="plain" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Form({
  children,
  submit,
  action,
}: {
  children: ReactNode;
  submit: (data: FormData) => Promise<void>;
  action: string;
}) {
  const [error, fail] = useState(""),
    [busy, set] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    set(true);
    fail("");
    try {
      await submit(new FormData(e.currentTarget));
    } catch (err) {
      fail((err as Error).message);
    } finally {
      set(false);
    }
  }
  return (
    <form onSubmit={send}>
      {children}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="primary" disabled={busy}>
        {busy ? "Please wait…" : action}
      </button>
    </form>
  );
}
export function CategoryField({ value = "Food" }: { value?: string }) {
  return (
    <label>
      Category
      <select name="category" defaultValue={value}>
        {categories.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
    </label>
  );
}
export function Pager({
  offset,
  set,
  more,
}: {
  offset: number;
  set: (n: number) => void;
  more: boolean;
}) {
  return offset || more ? (
    <div className="line">
      <button type="button" disabled={!offset} onClick={() => set(offset - 50)}>
        <ChevronLeft />
        Previous
      </button>
      Page {1 + offset / 50}
      <button type="button" disabled={!more} onClick={() => set(offset + 50)}>
        Next
        <ChevronRight />
      </button>
    </div>
  ) : null;
}
