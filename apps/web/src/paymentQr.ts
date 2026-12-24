// Draw the same module grid for display and export, with four clear modules on every edge.
export async function paintPayment(canvas: HTMLCanvasElement, uri: string) {
  const { create } = await import("qrcode");
  const { modules } = create(uri, { errorCorrectionLevel: "Q" });
  const n = modules.size;
  const scale = Math.ceil(1200 / (n + 8));
  canvas.width = canvas.height = (n + 8) * scale;
  const c = canvas.getContext("2d");
  if (!c) throw Error("Your browser cannot draw this QR.");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.scale(scale, scale);
  c.translate(4, 4);
  function box(x: number, y: number, size: number, r: number, color: string) {
    if (!c) return;
    c.fillStyle = color;
    c.beginPath();
    c.roundRect(x, y, size, size, r);
    c.fill();
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if ((y < 7 && (x < 7 || x >= n - 7)) || (x < 7 && y >= n - 7)) continue;
      if (modules.get(y, x)) box(x, y, 1, 0.32, "#19193d");
    }
  for (const [x, y] of [
    [0, 0],
    [n - 7, 0],
    [0, n - 7],
  ] as const) {
    box(x, y, 7, 1.3, "#362d91");
    box(x + 1, y + 1, 5, 0.8, "white");
    box(x + 2, y + 2, 3, 0.65, "#5145cc");
  }
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error("Cannot export QR."))), "image/png"),
  );
}
