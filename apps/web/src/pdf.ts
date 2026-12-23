import { scale } from "./finance";
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { generated, logo, type Report } from "./reportData";
import { categoryRows, totals, monthTitle, rollup } from "./finance";

const ink = "#1d2745",
  muted = "#50607b",
  paper = "#ffffff",
  lavender = "#f2f3fc",
  purple = "#5145cc",
  teal = "#087964",
  red = "#ae394c";
const color = (s: string) =>
  rgb(...([1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255) as [number, number, number]));
export async function pdf(report: Report) {
  const { data, name, period, currency } = report;
  const digits = scale(currency) === 1 ? 0 : 2;
  const fmt = (v: number) =>
    (v / scale(currency)).toLocaleString(currency === "INR" ? "en-IN" : "en-US", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  const doc = await PDFDocument.create();
  doc.setTitle(`SpendMeld • ${monthTitle(period)}`);
  doc.setAuthor("SpendMeld");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mark = await doc.embedPng(logo());
  let page: PDFPage;
  let y = 0;
  const rect = (x: number, top: number, w: number, h: number, fill: string) =>
    page.drawRectangle({ x, y: 842 - top - h, width: w, height: h, color: color(fill) });
  const text = (
    s: string,
    x: number,
    top: number,
    size = 10,
    fill = ink,
    heavy = false,
    right = false,
  ) => {
    const font = heavy ? bold : regular;
    page.drawText(s, {
      x: right ? x - font.widthOfTextAtSize(s, size) : x,
      y: 842 - top - size,
      font,
      size,
      color: color(fill),
    });
  };
  // Use the device's own text shaping for names or notes outside WinAnsi.
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Cannot render report text");
  const plain = (s: string) => Array.from(s).every((ch) => (ch.codePointAt(0) ?? 0) < 127);
  const width = (s: string, size: number) => {
    if (plain(s)) return regular.widthOfTextAtSize(s, size);
    ctx.font = `${size}px sans-serif`;
    return ctx.measureText(s).width;
  };
  const wrap = (s: string, max: number, size: number) => {
    let line = "";
    const result: string[] = [];
    for (const ch of Array.from(s)) {
      if (line && width(line + ch, size) > max) {
        result.push(line);
        line = "";
      }
      line += ch;
    }
    return [...result, line];
  };
  async function label(s: string, x: number, top: number, size: number, fill = ink) {
    if (plain(s)) {
      text(s, x, top, size, fill);
      return;
    }
    canvas.width = Math.ceil(width(s, size) * 3 + 12);
    canvas.height = Math.ceil(size * 4.8);
    const c = canvas.getContext("2d");
    if (!c) throw Error("Cannot render report text");
    c.scale(3, 3);
    c.font = `${size}px sans-serif`;
    c.fillStyle = fill;
    c.fillText(s, 1, size * 1.15);
    const image = await doc.embedPng(canvas.toDataURL());
    page.drawImage(image, {
      x: x - 1,
      y: 842 - top - canvas.height / 3 + size * 0.2,
      width: canvas.width / 3,
      height: canvas.height / 3,
    });
  }
  function start() {
    page = doc.addPage([595, 842]);
    rect(0, 0, 595, 80, ink);
    page.drawImage(mark, { x: 32, y: 783, width: 38, height: 38 });
    text("SpendMeld", 80, 24, 21, paper, true);
    text("FINANCIAL STATEMENT", 81, 50, 7, "#d0ceff", true);
    text(monthTitle(period), 562, 22, 17, paper, true, true);
    text(`${currency}   /   ${generated(report)}`, 562, 48, 8, "#d0ceff", false, true);
    y = 102;
  }
  let heading = "",
    headers: string[] = [],
    positions: number[] = [],
    rightStart = 1;
  function header() {
    if (y > 712) start();
    text(heading, 32, y, 14, ink, true);
    y += 26;
    rect(32, y, 531, 23, purple);
    headers.forEach((h, i) => {
      text(h, positions[i], y + 6, 8.5, paper, true, i >= rightStart);
    });
    y += 23;
  }
  function section(title: string, labels: string[], xs: number[], right = 1) {
    heading = title;
    headers = labels;
    positions = xs;
    rightStart = right;
    y += 17;
    header();
  }
  async function row(cells: string[], i: number, notes: string[] = [], height = 24) {
    const h = height + notes.length * 12;
    if (y + h > 784) {
      start();
      header();
    }
    if (i % 2 === 0) rect(32, y, 531, h, lavender);
    for (let j = 0; j < cells.length; j++) {
      if (j >= rightStart) text(cells[j], positions[j], y + 6, 9, ink, false, true);
      else await label(cells[j], positions[j], y + 6, 9);
    }
    for (let j = 0; j < notes.length; j++) await label(notes[j], 42, y + 21 + 12 * j, 8, muted);
    y += h;
  }
  start();
  const t = totals(data.entries);
  text("Prepared for", 32, y, 9, muted);
  const lines = wrap(name, 380, 11);
  for (const line of lines) {
    await label(line, 104, y - 2, 11);
    y += 14;
  }
  y += 9;
  ["Income", "Expenses", "Net savings"].forEach((key, i) => {
    const x = 32 + i * 180;
    rect(x, y, 171, 57, i === 2 ? "#e5f8f3" : lavender);
    text(key, x + 11, y + 8, 9, muted);
    const n = [t.income, t.spent, t.net][i],
      v = fmt(n);
    text(
      v,
      x + 11,
      y + 24,
      Math.min(15, 149 / bold.widthOfTextAtSize(v, 1)),
      i === 2 ? (n >= 0 ? teal : red) : ink,
      true,
    );
  });
  y += 69;
  text(
    `${data.entries.length} transactions   /   Savings rate ${t.rate === null ? "N/A" : `${(t.rate * 100).toFixed(1)}%`}   /   Internal transfers ${fmt(data.transfers.reduce((n, m) => n + m.amount, 0))}`,
    32,
    y,
    9,
    muted,
  );
  y += 16;
  text(
    "Expenses include your allocated group shares. Transfers and repayments are excluded from net savings.",
    32,
    y,
    9,
    muted,
  );
  y += 17;
  const categories = categoryRows(data);
  if (categories.length) {
    section("Spending and limits", ["Category", "Spent", "Budget", "Remaining"], [42, 273, 414, 551]);
    for (const [i, c] of categories.entries())
      await row(
        [
          c.category,
          fmt(c.spent),
          c.budget ? fmt(c.budget) : "Unset",
          c.budget ? fmt(c.budget - c.spent) : "-",
        ],
        i,
      );
  }
  section(
    period.length === 4 ? "Monthly cash flow" : "Daily cash flow",
    ["Period", "Income", "Expenses", "Net savings", "Count"],
    [42, 208, 349, 489, 550],
  );
  for (const [i, b] of rollup(period, data).entries())
    await row([b.key, fmt(b.income), fmt(b.spent), fmt(b.net), String(b.rows.length)], i, [], 19);
  if (data.entries.length) {
    section(
      "Transactions",
      ["Date", "Description", "Category", "Type", "Amount"],
      [42, 110, 272, 370, 551],
      4,
    );
    for (const [i, e] of data.entries.entries()) {
      const [title, ...rest] = wrap(e.title, 153, 9);
      const notes = [
        ...rest,
        ...wrap(
          [
            e.circle ? `Group: ${e.circle}` : e.account || "Unassigned",
            e.subcategory,
            e.tags && `Tags: ${e.tags}`,
            e.note,
          ]
            .filter(Boolean)
            .join("  /  "),
          502,
          8,
        ),
        `ID  ${e.id}`,
      ];
      await row([e.day, title, e.category, e.kind, fmt(e.amount)], i, notes, 27);
    }
  }
  if (data.transfers.length) {
    section("Internal transfers", ["Date", "Movement", "Amount"], [42, 110, 551], 2);
    for (const [i, m] of data.transfers.entries()) {
      const [title, ...rest] = wrap(`${m.sender} to ${m.receiver}`, 300, 9);
      await row([m.day, title, fmt(m.amount)], i, [...rest, `ID  ${m.id}`]);
    }
  }
  const count = doc.getPageCount();
  doc.getPages().forEach((p, i) => {
    page = p;
    rect(32, 797, 531, 1, "#d8dcec");
    text(`SPENDMELD    /    PRIVATE    /    ${currency}`, 32, 808, 8, muted, true);
    text(`Page ${i + 1} of ${count}`, 562, 808, 8, muted, false, true);
  });
  return doc.save();
}
