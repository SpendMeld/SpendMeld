export async function saveFile(data: Uint8Array, name: string, _mime: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: _mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
