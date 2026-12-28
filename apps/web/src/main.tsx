import { ProfileSettings } from "./settings";
import { AccountPhone } from "./phone";
import { factor } from "./finance";
import { Choice, SwitchServer } from "./connection";

import { mobile, unit, currencies, currency, chooseCurrency } from "./finance";
import { download } from "./reportData";
import { lazy, Suspense, useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  Sparkles,
  Plane,
  QrCode,
  CreditCard,
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  ChartPie,
  Plus,
  LogOut,
  RefreshCw,
  Trash2,
  Search,
  ChevronRight,
  ChevronLeft,
  Settings,
  CalendarDays,
  WalletCards,
  Files,
  Sun,
  Moon,
  LockKeyhole,
  MoreHorizontal,
  Bookmark,
  Copy,
  ShieldCheck,
  Cloud,
} from "lucide-react";
import {
  Brand,
  Form,
  CategoryField,
  Modal,
  Pager,
  money,
  today,
  minor,
  categories,
  icons,
  api,
  useRead,
  type User,
  type Group,
  type Personal,
} from "./core";
import { Privacy, PrivacyLink } from "./privacy";
import { Login, EntryForm } from "./forms";

import {
  offline,
  syncBuild,
  type Wallet,
  type Statement,
  monthTitle,
  categoryRows,
  shiftMonth,
} from "./finance";

import { Metrics, Charts, Calendar, Row } from "./insights";
import { VaultGate, DeviceSettings, useAutoLock } from "./device";
import { lock } from "./local";
import "./style.css";
import "./design.css";
import "./workspace.css";
const Assistant = lazy(() => import("./assistant").then((m) => ({ default: m.Assistant })));
const Groups = lazy(() => import("./groups").then((m) => ({ default: m.Groups })));
const Accounts = lazy(() => import("./accounts").then((m) => ({ default: m.Accounts })));
const Reports = lazy(() => import("./reports").then((m) => ({ default: m.Reports })));
const Payments = lazy(() => import("./payments").then((m) => ({ default: m.Payments })));
const Locker = lazy(() => import("./payments").then((m) => ({ default: m.Locker })));
const BackupPanel = lazy(() => import("./backups").then((m) => ({ default: m.BackupPanel })));
const tabs = {
  Overview: LayoutDashboard,
  Transactions: ArrowLeftRight,
  Calendar: CalendarDays,
  Groups: Users,
  Accounts: WalletCards,
  Budgets: ChartPie,
  Reports: Files,
  Collect: QrCode,
  "CC Manager": CreditCard,
  "Travel Mode": Plane,
  "Finance Assistant": Sparkles,
};
type Page = keyof typeof tabs;
function useReveal() {
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) {
            e.target.classList.add("reveal");
            observer.unobserve(e.target);
          }
      },
      { threshold: 0.03 },
    );
    const scan = () => {
      for (const el of document.querySelectorAll(".card:not(.reveal),.strip:not(.reveal)"))
        observer.observe(el);
    };
    const changes = new MutationObserver(scan);
    changes.observe(document.body, { childList: true, subtree: true });
    scan();
    return () => {
      changes.disconnect();
      observer.disconnect();
    };
  }, []);
}
function SessionGuard() {
  useAutoLock();
  return null;
}
function Dashboard({ user: initial }: { user: User }) {
  const [user, updateUser] = useState(initial);
  const [lockerVersion, relock] = useState(0);
  const [page, go] = useState<Page>("Overview"),
    [month, choose] = useState(today().slice(0, 7)),
    [annual, yearly] = useState(false);
  const [modal, show] = useState(!offline && location.pathname === "/delete-account" ? "Account" : ""),
    [version, bump] = useState(0),
    [error, fail] = useState("");
  const [dark, night] = useState(localStorage.getItem("appearance") === "night");
  const [search, find] = useState(""),
    [cat, filter] = useState(""),
    [offset, setOffset] = useState(0),
    [kind, changeKind] = useState(""),
    [account, setAccount] = useState("");
  const [selected, pick] = useState<Personal>(),
    [day, changeDay] = useState<string>();
  const supportsYear = ["Overview", "Calendar", "Reports", "Transactions"].includes(page);
  const period = supportsYear && annual ? month.slice(0, 4) : month;
  const groups = useRead<Group[]>("/groups", version);
  const noPeriod = ["Groups", "Collect", "CC Manager", "Travel Mode", "Finance Assistant"].includes(
    page,
  );
  const statement = useRead<Statement>(noPeriod ? "" : `/statement?period=${period}`, version);
  const data = statement.data;
  const wallets = useRead<Wallet[]>(
    page === "Accounts" || page === "Transactions" ? "/wallets" : "",
    version,
  );
  const rules = useRead<{ source: string; title: string; due: string; amount: number; kind: string }[]>(
    page === "Transactions" ? "/schedules" : "",
    version,
  );
  const templates = useRead<Personal[]>(page === "Transactions" ? "/templates" : "", version);
  const problem =
    error || groups.error || statement.error || rules.error || templates.error || wallets.error;
  const spending = data ? categoryRows(data) : [];
  const budget = spending.find((c) => c.category === modal);
  const filtered = (data?.entries ?? []).filter(
    (e) =>
      (!kind || e.kind === kind) &&
      (!cat || e.category === cat) &&
      (!account ||
        e.wallet === account ||
        (account === "group" && e.gid) ||
        (account === "none" && !e.wallet && !e.gid)) &&
      [e.title, e.subcategory, e.circle, e.tags, e.note, e.account]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  useReveal();
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "night" : "day";
    localStorage.setItem("appearance", dark ? "night" : "day");
  }, [dark]);
  const close = () => {
    show("");
    pick(undefined);
    changeDay(undefined);
  };
  const refresh = () => {
    bump((v) => v + 1);
    close();
    fail("");
  };
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const navigate = (tab: Page) => {
    go(tab);
    refresh();
    find("");
    filter("");
    setOffset(0);
    setAccount("");
    changeKind("");
    window.scrollTo({ top: 0, behavior: reduced() ? "instant" : "smooth" });
  };
  const update = (m: string) => {
    if (m >= "1900-01" && m <= "2200-12" && m.length === 7) {
      choose(m);
      setOffset(0);
    }
  };
  const step = (by: number) => update(shiftMonth(month, by * (annual && supportsYear ? 12 : 1)));
  const open = (e: Personal) => {
    pick(e);
    show("Transaction details");
  };
  const add = (d?: string) => {
    changeDay(d);
    show("Add transaction");
  };
  async function remove(id: string) {
    if (!confirm("Void this transaction?")) return;
    try {
      await api(`/entries/${id}`, {}, "DELETE");
      setOffset(0);
      refresh();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  async function template(id: string, drop = false) {
    try {
      await api(
        drop ? `/templates/${id}` : "/templates",
        drop ? {} : { source: id },
        drop ? "DELETE" : "POST",
      );
      refresh();
    } catch (e) {
      close();
      fail((e as Error).message);
    }
  }
  const navButton = (tab: Page) => {
    const Icon = tabs[tab];
    return (
      <button
        key={tab}
        type="button"
        aria-current={page === tab ? "page" : undefined}
        className={page === tab ? "active" : ""}
        onClick={() => navigate(tab)}
      >
        <Icon />
        {tab === "Groups" ? "Split bills" : tab}
      </button>
    );
  };
  const allTabs = Object.keys(tabs) as Page[];
  return (
    <div className="shell">
      {offline && <SessionGuard />}
      <aside>
        <Brand />
        <nav aria-label="Main">
          {allTabs.map(navButton)}
          <button
            type="button"
            className={`nav-extra ${allTabs.indexOf(page) > 3 ? "active" : ""}`}
            onClick={() => show("More")}
          >
            <MoreHorizontal />
            More
          </button>
        </nav>
        <div className="spacer" />
        <div className="mode">
          {offline ? <ShieldCheck /> : <Cloud />}
          {syncBuild
            ? "Private vault"
            : offline
              ? "Device only"
              : mobile
                ? "Connected"
                : "Web workspace"}
        </div>
        <div className="tools">
          <button
            className="plain"
            type="button"
            aria-label={dark ? "Light mode" : "Dark mode"}
            onClick={() => night(!dark)}
          >
            {dark ? <Sun /> : <Moon />}
          </button>
          {offline && (
            <button type="button" className="plain" aria-label="Lock vault" onClick={lock}>
              <LockKeyhole />
            </button>
          )}
          <button
            type="button"
            className="profile"
            aria-label={`Account settings · ${user.name}`}
            onClick={() => show("Account")}
          >
            <i aria-hidden="true" data-initial={user.name.charAt(0).toUpperCase()} />
            <span>Settings</span>
            <Settings />
          </button>
        </div>
      </aside>
      <main className="content">
        <header className="line wrap">
          <div>
            <small className="eyebrow">{offline ? "OFFLINE LEDGER" : "PERSONAL LEDGER"}</small>
            <h1>{page === "Groups" ? "Split bills" : page}</h1>
          </div>
          <div className="actions">
            <button
              type="button"
              aria-label={`Change currency · ${currency}`}
              className="currency-button"
              onClick={() => show("Currency")}
            >
              {currency}
            </button>
            <button type="button" aria-label="Refresh" onClick={refresh}>
              <RefreshCw />
            </button>
            {!noPeriod && !["Reports", "Accounts"].includes(page) && (
              <button
                type="button"
                className="primary"
                onClick={() => (page === "Budgets" ? show("Set budget") : add())}
              >
                <Plus />
                {page === "Budgets" ? "Set budget" : "Add transaction"}
              </button>
            )}
          </div>
        </header>
        {!noPeriod && (
          <div className="line wrap period">
            <div className="date-tools">
              <button type="button" aria-label="Previous period" onClick={() => step(-1)}>
                <ChevronLeft />
              </button>
              <button type="button" className="date-label" onClick={() => show("Choose period")}>
                <CalendarDays />
                {monthTitle(period)}
              </button>
              <button type="button" aria-label="Next period" onClick={() => step(1)}>
                <ChevronRight />
              </button>
            </div>
            {supportsYear && (
              <div className="segments">
                <button
                  type="button"
                  aria-pressed={!annual}
                  onClick={() => {
                    yearly(false);
                    setOffset(0);
                  }}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  aria-pressed={annual}
                  onClick={() => {
                    yearly(true);
                    setOffset(0);
                  }}
                >
                  Yearly
                </button>
              </div>
            )}
          </div>
        )}
        <Suspense fallback={<p role="status">Loading…</p>}>
          {page === "Collect" && <Payments user={user} />}
          {page === "CC Manager" && <Locker key={lockerVersion} user={user} />}
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
          {!data && !noPeriod && !problem && (
            <p className="empty" role="status">
              Loading ledger…
            </p>
          )}
          {data && ["Overview", "Calendar"].includes(page) && <Metrics data={data} />}
          {page === "Overview" && data && (
            <>
              <Charts data={data} period={period} />
              <button type="button" className="strip" onClick={() => navigate("Groups")}>
                <Users />
                <b>Group balances</b>
                <span>
                  You owe {money((groups.data ?? []).reduce((n, g) => n + Math.max(-g.net, 0), 0))}
                </span>
                <span>
                  You get {money((groups.data ?? []).reduce((n, g) => n + Math.max(g.net, 0), 0))}
                </span>
                <ChevronRight />
              </button>
            </>
          )}
          {data && page === "Calendar" && (
            <Calendar
              key={period}
              data={data}
              period={period}
              select={(m) => {
                yearly(false);
                update(m);
              }}
              add={add}
              open={open}
            />
          )}
          {data && page === "Reports" && <Reports name={user.name} period={period} data={data} />}
          {data && page === "Accounts" && (
            <Accounts wallets={wallets.data ?? []} data={data} refresh={refresh} />
          )}
          {data && (page === "Overview" || page === "Transactions") && (
            <section className="card">
              {page === "Overview" ? (
                <div className="line">
                  <h3>Recent transactions</h3>
                  <button type="button" className="link" onClick={() => navigate("Transactions")}>
                    View all
                    <ChevronRight />
                  </button>
                </div>
              ) : (
                <div className="filters">
                  <label className="search" aria-label="Search transactions">
                    <Search />
                    <input
                      aria-label="Search transactions"
                      placeholder="Name, tag or note"
                      maxLength={100}
                      value={search}
                      onChange={(e) => {
                        find(e.target.value);
                        setOffset(0);
                      }}
                    />
                  </label>
                  <select
                    aria-label="Category filter"
                    value={cat}
                    onChange={(e) => {
                      filter(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">All categories</option>
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Type filter"
                    value={kind}
                    onChange={(e) => {
                      changeKind(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">Both types</option>
                    <option value="income">Income</option>
                    <option value="expense">Expense</option>
                  </select>
                  <select
                    aria-label="Account filter"
                    value={account}
                    onChange={(e) => {
                      setAccount(e.target.value);
                      setOffset(0);
                    }}
                  >
                    <option value="">All accounts</option>
                    <option value="group">Group shares</option>
                    <option value="none">Unassigned</option>
                    {wallets.data?.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="link"
                    onClick={async () => {
                      try {
                        await download(
                          {
                            period,
                            name: user.name,
                            data: { ...data, entries: filtered },
                            created: new Date().toISOString(),
                          },
                          "csv",
                        );
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    }}
                  >
                    Export CSV
                  </button>
                </div>
              )}
              {filtered.slice(offset, offset + (page === "Overview" ? 5 : 50)).map((e) => (
                <Row key={e.id} entry={e} open={open} />
              ))}
              {!filtered.length && (
                <div className="empty">
                  <p>
                    {data.entries.length
                      ? "No matching transactions."
                      : "No transactions for this period."}
                  </p>
                  <button
                    type="button"
                    className="link"
                    onClick={() => (data.entries.length ? navigate(page) : add())}
                  >
                    {data.entries.length ? "Clear filters" : "Record your first entry"}
                    <ChevronRight />
                  </button>
                </div>
              )}
              {page === "Transactions" && (
                <Pager offset={offset} set={setOffset} more={filtered.length > offset + 50} />
              )}
            </section>
          )}
          {page === "Transactions" && (
            <section className="card">
              <h3>Templates</h3>
              {!templates.data?.length && (
                <p>Open a personal transaction and save it as a template to reuse the details.</p>
              )}
              {templates.data?.map((e) => (
                <div key={e.id} className="row wrap">
                  <b>
                    {e.title} · {money(e.amount)}
                  </b>
                  <div className="actions">
                    <button
                      type="button"
                      onClick={() => {
                        pick(e);
                        add();
                      }}
                    >
                      Use template
                    </button>
                    <button
                      type="button"
                      aria-label="Remove template"
                      onClick={() => template(e.id, true)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
            </section>
          )}
          {page === "Transactions" && !!rules.data?.length && (
            <section className="card">
              <h3>Monthly transactions</h3>
              <p>Voiding an individual transaction leaves its schedule active.</p>
              {rules.data.map((rule) => (
                <div className="row wrap" key={rule.source}>
                  <div>
                    <b>{rule.title}</b>
                    <small>
                      {rule.kind} · Next {rule.due}
                    </small>
                  </div>
                  <b>{money(rule.amount)}</b>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!confirm("Stop future transactions?")) return;
                      try {
                        await api(`/schedules/${rule.source}`, {}, "DELETE");
                        refresh();
                      } catch (e) {
                        fail((e as Error).message);
                      }
                    }}
                  >
                    Stop
                  </button>
                </div>
              ))}
            </section>
          )}
          {page === "Budgets" && (
            <>
              <p>Monthly category limits include your share of group expenses.</p>
              <div className="grid">
                {categories.map((c) => {
                  const row = spending.find((r) => r.category === c),
                    spent = row?.spent ?? 0,
                    limit = row?.budget ?? 0,
                    Icon = icons[c];
                  return (
                    <button type="button" key={c} className="card group" onClick={() => show(c)}>
                      <i>
                        <Icon />
                      </i>
                      <h3>{c}</h3>
                      <b>
                        {money(spent)} {limit ? `of ${money(limit)}` : "spent"}
                      </b>
                      <progress aria-label={`${c} budget`} max={limit || 1} value={limit ? spent : 0} />
                      <small className={limit && spent > limit ? "negative" : ""}>
                        {!limit
                          ? "Set a limit"
                          : money(Math.abs(limit - spent)) + (spent > limit ? " over" : " left")}
                      </small>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {page === "Finance Assistant" && (
            <Assistant period={annual ? month.slice(0, 4) : month} version={version} />
          )}
          {(page === "Groups" || page === "Travel Mode") && (
            <Groups
              key={page}
              travel={page === "Travel Mode"}
              user={user}
              groups={groups.data ?? []}
              version={version}
              refresh={refresh}
            />
          )}

          {modal && (
            <Modal title={modal === "Account" ? "Settings" : modal} close={close}>
              {modal === "Currency" ? (
                <>
                  <p>
                    Each currency has separate transactions, groups and reports. No exchange rate is
                    applied.
                  </p>
                  <label>
                    Ledger currency
                    <select
                      value={currency}
                      onChange={(e) => {
                        chooseCurrency(e.target.value);
                        close();
                      }}
                    >
                      {currencies.map((code) => (
                        <option key={code} value={code}>
                          {code} · {new Intl.DisplayNames(["en"], { type: "currency" }).of(code)}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              ) : modal === "More" ? (
                <div className="more-nav">
                  {allTabs.slice(4).map(navButton)}
                  <button type="button" onClick={() => show("Account")}>
                    <Settings />
                    Settings
                  </button>
                </div>
              ) : modal === "Choose period" ? (
                <>
                  <div className="line">
                    <button
                      type="button"
                      aria-label="Previous year"
                      onClick={() => update(shiftMonth(month, -12))}
                    >
                      <ChevronLeft />
                    </button>
                    <b>{month.slice(0, 4)}</b>
                    <button
                      type="button"
                      aria-label="Next year"
                      onClick={() => update(shiftMonth(month, 12))}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                  <div className="pick-month">
                    {Array.from(
                      { length: 12 },
                      (_, i) => `${month.slice(0, 4)}-${String(i + 1).padStart(2, "0")}`,
                    ).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={month === m}
                        onClick={() => {
                          update(m);
                          yearly(false);
                          close();
                        }}
                      >
                        {monthTitle(m).split(" ")[0].slice(0, 3)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      update(today().slice(0, 7));
                      close();
                    }}
                  >
                    Today
                  </button>
                </>
              ) : modal === "Transaction details" && selected ? (
                <div className="detail">
                  <h2>{selected.title}</h2>
                  <h3>
                    {money(selected.amount)} · {selected.kind}
                  </h3>
                  <p>
                    {selected.day} · {selected.category} {selected.subcategory}
                  </p>
                  <p>
                    {selected.circle ? `Group · ${selected.circle}` : selected.account || "Unassigned"}
                  </p>
                  {selected.tags && <p>Tags · {selected.tags}</p>}
                  {selected.note && <p>{selected.note}</p>}
                  {selected.gid ? (
                    <button type="button" onClick={() => navigate("Groups")}>
                      View groups
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => add()}>
                        <Copy />
                        Duplicate
                      </button>
                      <button type="button" onClick={() => template(selected.id)}>
                        <Bookmark />
                        Save as template
                      </button>
                      <button type="button" className="negative" onClick={() => remove(selected.id)}>
                        <Trash2 />
                        Void transaction
                      </button>
                    </>
                  )}
                </div>
              ) : modal === "Add transaction" ? (
                <EntryForm
                  month={month}
                  selectedDay={day}
                  initial={selected}
                  done={() => {
                    setOffset(0);
                    refresh();
                  }}
                />
              ) : modal === "Account" ? (
                <div className="preferences">
                  <div className="identity">
                    <span aria-hidden="true">{[...user.name][0]?.toUpperCase()}</span>
                    <div>
                      <h3>{user.name}</h3>
                      <p>{offline ? "Offline · This browser" : user.email || "Shared workspace"}</p>
                    </div>
                  </div>
                  <div className="settings-columns">
                    <section>
                      <h3>
                        <Settings /> Profile &amp; preferences
                      </h3>
                      <div className="setting-actions">
                        <button type="button" onClick={() => night(!dark)}>
                          {dark ? <Sun /> : <Moon />}
                          {dark ? "Use light theme" : "Use dark theme"}
                        </button>
                        <button type="button" onClick={() => show("Currency")}>
                          <WalletCards /> Currency · {currency}
                        </button>
                      </div>
                      <details>
                        <summary>Account ID</summary>
                        <code className="account-uuid">{user.id}</code>
                      </details>
                      <ProfileSettings
                        user={user}
                        rename={(name) => {
                          updateUser({ ...user, name });
                          bump((v) => v + 1);
                        }}
                        relock={() => relock((v) => v + 1)}
                      />
                    </section>
                    <section>
                      <h3>
                        <ShieldCheck /> Privacy &amp; data
                      </h3>
                      {offline ? (
                        <DeviceSettings />
                      ) : (
                        <>
                          {user.canManageBackups && <BackupPanel />}
                          <AccountPhone user={user} />
                          <Form
                            action="Sign out"
                            submit={async (data) => {
                              await api("/logout", { all: data.has("all") });
                              window.dispatchEvent(new Event("signedout"));
                            }}
                          >
                            <label className="choice">
                              <input type="checkbox" name="all" />
                              <LogOut />
                              Sign out on all devices
                            </label>
                          </Form>
                          <div className="actions wrap">
                            <SwitchServer />
                            <PrivacyLink />
                          </div>
                          <details className="deletion">
                            <summary>Delete account</summary>
                            <p>
                              Deleting removes your credentials, budgets and personal transactions
                              permanently. Shared amounts remain under a former member label for other
                              participants. Settle outstanding balances first if possible.
                            </p>
                            <Form
                              action="Permanently delete account"
                              submit={async (data) => {
                                if (!confirm("Permanently delete your account? This cannot be undone."))
                                  return;
                                await api("/account", { password: data.get("password") }, "DELETE");
                                await (await import("./payments"))
                                  .eraseCards(user.id)
                                  .catch(() =>
                                    alert(
                                      "Your account was deleted. Clear this device’s site data to erase any remaining encrypted references.",
                                    ),
                                  );
                                history.replaceState(null, "", "/");
                                window.dispatchEvent(new Event("signedout"));
                              }}
                            >
                              <label>
                                {user.google || !user.email
                                  ? "Sign in again, then type DELETE within five minutes"
                                  : "Confirm password"}
                                <input
                                  type="password"
                                  name="password"
                                  autoComplete="current-password"
                                  required
                                  minLength={user.google || !user.email ? 6 : 12}
                                />
                              </label>
                            </Form>
                          </details>
                        </>
                      )}
                    </section>
                  </div>
                </div>
              ) : (
                <Form
                  action="Save budget"
                  submit={async (d) => {
                    await api(
                      "/budgets",
                      {
                        month,
                        amount: minor(String(d.get("amount"))),
                        category: modal === "Set budget" ? d.get("category") : modal,
                      },
                      "PUT",
                    );
                    refresh();
                  }}
                >
                  {modal === "Set budget" && <CategoryField />}
                  <label>
                    Limit for {month} ({unit()})
                    <input
                      required
                      name="amount"
                      inputMode="decimal"
                      defaultValue={budget?.budget ? budget.budget / factor() : ""}
                    />
                  </label>
                  <small>Enter 0 to remove the limit.</small>
                </Form>
              )}
            </Modal>
          )}
        </Suspense>
      </main>
    </div>
  );
}
function App() {
  const [chosen, choose] = useState(!mobile),
    [code, setCode] = useState(currency);
  useEffect(() => {
    const change = () => setCode(currency);
    window.addEventListener("currencychange", change);
    return () => window.removeEventListener("currencychange", change);
  }, []);

  const [user, set] = useState<User | null>(),
    [error, fail] = useState("");
  useEffect(() => {
    const logout = () => set(null);
    window.addEventListener("signedout", logout);
    if (offline) set(null);
    else
      api<User>("/me")
        .then(set)
        .catch((e) => fail(e.message));
    return () => window.removeEventListener("signedout", logout);
  }, []);
  if (!chosen) return <Choice ready={() => choose(true)} />;
  if (user === undefined)
    return (
      <div className="empty">
        {error || "Opening SpendMeld…"}
        {error && (
          <button type="button" onClick={() => location.reload()}>
            Retry
          </button>
        )}
      </div>
    );
  return user ? (
    <Dashboard user={user} key={code} />
  ) : offline ? (
    <VaultGate done={set} />
  ) : (
    <Login done={set} />
  );
}
const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    !offline && location.pathname === "/privacy" ? (
      <main className="content">
        <h1>SpendMeld privacy policy</h1>
        <Privacy />
        <a href="/">Back to SpendMeld</a>
      </main>
    ) : (
      <App />
    ),
  );
