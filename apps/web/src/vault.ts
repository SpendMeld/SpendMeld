// One authenticated snapshot per device. CAS prevents a stale view overwriting a newer revision.
import { z } from "zod";
const envelope = z.strictObject({
  format: z.literal("outlay-2"),
  salt: z.string().length(24),
  iv: z.string().length(16),
  body: z.string().max(48 * 1024 * 1024),
});
type Envelope = z.infer<typeof envelope>;
type Opened<T> = { key: CryptoKey; box: Envelope; state: T };
let database: Promise<IDBDatabase> | undefined;
function open() {
  database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open("outlay-private", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("vault");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return database;
}
export async function current(slot = "book"): Promise<Envelope | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const read = db.transaction("vault").objectStore("vault").get(slot);
    read.onsuccess = () => resolve(read.result);
    read.onerror = () => reject(read.error);
  });
}
export async function commit(expected: string | undefined, box?: Envelope, slot = "book") {
  const db = await open();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("vault", "readwrite");
    const table = tx.objectStore("vault"),
      read = table.get(slot);
    read.onsuccess = () => {
      if (read.result?.iv !== expected) {
        tx.abort();
        return;
      }
      if (box) table.put(box, slot);
      else table.delete(slot);
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(Error("Save failed. Check storage and reopen the vault before retrying."));
  });
}
export function toBase64(data: Uint8Array) {
  let raw = "";
  for (let i = 0; i < data.length; i += 16384)
    raw += String.fromCharCode(...data.subarray(i, i + 16384));
  return btoa(raw);
}
const bytes = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const encode = new TextEncoder();
async function derive(passphrase: string, salt: string) {
  if (passphrase.length < 12 || passphrase.length > 128) throw Error("Use 12–128 characters.");
  const root = await crypto.subtle.importKey("raw", encode.encode(passphrase), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt: bytes(salt) },
    root,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function seal<T>(state: T, key: CryptoKey, salt: string): Promise<Opened<T>> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encode.encode(JSON.stringify(state)),
  );
  const box = envelope.parse({
    format: "outlay-2",
    salt,
    iv: toBase64(iv),
    body: toBase64(new Uint8Array(encrypted)),
  });
  return { state, key, box };
}
export async function create<T>(passphrase: string, state: T) {
  const salt = toBase64(crypto.getRandomValues(new Uint8Array(16)));
  return seal(state, await derive(passphrase, salt), salt);
}
export async function unlock<T>(
  passphrase: string,
  source: unknown,
  validate: (value: unknown) => T,
): Promise<Opened<T>> {
  try {
    const box = envelope.parse(source),
      key = await derive(passphrase, box.salt);
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes(box.iv) },
      key,
      bytes(box.body),
    );
    return { box, key, state: validate(JSON.parse(new TextDecoder().decode(data))) };
  } catch {
    throw Error("Unable to unlock. Check the passphrase and backup file.");
  }
}
