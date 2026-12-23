import { Capacitor } from "@capacitor/core";
import { toBase64 } from "./vault";
export async function saveFile(data: Uint8Array, name: string, mime: string) {
  if (!Capacitor.isNativePlatform()) {
    const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return;
  }
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const { Share } = await import("@capacitor/share");
  const path = `exports/${crypto.randomUUID()}/${name}`;
  const { uri } = await Filesystem.writeFile({
    path,
    directory: Directory.Cache,
    data: toBase64(data),
    recursive: true,
  });
  try {
    await Share.share({ title: name, files: [uri] });
  } finally {
    await Filesystem.deleteFile({ path, directory: Directory.Cache });
  }
}
