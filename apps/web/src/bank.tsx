import { useState } from "react";
import { Form } from "./core";
import { saveFile } from "./native";

async function render(data: FormData) {
  const get = (k: string) => String(data.get(k) ?? "").trim();
  const account = get("number").replaceAll(" ", "");
  const code = get("ifsc").toUpperCase();
  if (!get("holder") || !get("bank")) throw Error("Enter the account holder and bank.");
  if (!/^\d{6,24}$/.test(account) || account !== get("confirm").replaceAll(" ", ""))
    throw Error("Check both account numbers. Use 6–24 digits.");
  if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(code))
    throw Error("Use an 11-character IFSC starting with four letters and zero.");
  const canvas = document.createElement("canvas");
  canvas.width = 1440;
  canvas.height = 1620;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Unable to render this card.");
  ctx.fillStyle = "#f6f6fc";
  ctx.fillRect(0, 0, 1440, 1620);
  ctx.fillStyle = "#5044cc";
  ctx.fillRect(0, 0, 1440, 288);
  const line = (text: string, y: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.font = `600 ${size}px sans-serif`;
    ctx.fillText(text, 92, y, 1256);
  };
  line("SpendMeld", 102, 48, "#85f4d4");
  line("Bank transfer", 214, 84, "white");
  let y = 390;
  for (const [key, value] of [
    ["Account holder", get("holder")],
    ["Bank", get("bank")],
    ["Account number", account],
    ["IFSC", code],
    ["Account type", get("type")],
  ]) {
    line(key.toUpperCase(), y, 36, "#5044cc");
    line(value, y + 95, 65, "#19193d");
    y += 222;
  }
  line("Confirm the recipient before transferring money.", 1529, 39, "#43425c");
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error("Unable to generate PNG.")))),
  );
  return { url: canvas.toDataURL(), bytes: new Uint8Array(await png.arrayBuffer()) };
}

export function BankCard({ name }: { name: string }) {
  const [card, preview] = useState<Awaited<ReturnType<typeof render>>>();
  const [error, fail] = useState("");
  async function download(pdf: boolean) {
    if (!card) return;
    try {
      if (!pdf) return await saveFile(card.bytes, "SpendMeld-bank.png", "image/png");
      const { PDFDocument } = await import("pdf-lib");
      const doc = await PDFDocument.create();
      doc
        .addPage([480, 540])
        .drawImage(await doc.embedPng(card.bytes), { x: 0, y: 0, width: 480, height: 540 });
      await saveFile(await doc.save(), "SpendMeld-bank.pdf", "application/pdf");
    } catch {
      fail("Could not export. Try again.");
    }
  }
  return (
    <section
      className="card"
      onInput={() => {
        preview(undefined);
        fail("");
      }}
    >
      <h2>Bank transfer card</h2>
      <p>
        For Indian accounts. Details stay on this device until you share the file. Never enter a PIN or
        CVV.
      </p>
      {!card ? (
        <Form action="Preview bank card" submit={async (d) => preview(await render(d))}>
          <label>
            Account holder
            <input name="holder" defaultValue={name} maxLength={60} autoComplete="off" required />
          </label>
          <label>
            Bank name
            <input name="bank" maxLength={60} autoComplete="off" required />
          </label>
          <label>
            Account number
            <input name="number" inputMode="numeric" autoComplete="off" maxLength={30} required />
          </label>
          <label>
            Repeat account number
            <input name="confirm" inputMode="numeric" autoComplete="off" maxLength={30} required />
          </label>
          <label>
            IFSC
            <input name="ifsc" maxLength={11} autoComplete="off" required />
          </label>
          <label>
            Account type
            <select name="type">
              <option>Savings</option>
              <option>Current</option>
              <option>Other</option>
            </select>
          </label>
        </Form>
      ) : (
        <>
          <img
            style={{ width: "100%", maxWidth: 380, borderRadius: 18 }}
            src={card.url}
            alt="Review your bank transfer details"
          />
          <p>Verify the account number and IFSC. Share privately.</p>
          <div className="actions wrap">
            <button type="button" onClick={() => download(false)}>
              Download PNG
            </button>
            <button type="button" onClick={() => download(true)}>
              Download PDF
            </button>
            <button type="button" onClick={() => preview(undefined)}>
              Clear details
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
