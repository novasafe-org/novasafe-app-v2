export function decodeBase64(base64: string): Uint8Array {
  if (!base64 || typeof base64 !== "string") {
    throw new Error("Preview payload was empty.");
  }
  const cleaned = base64.replace(/\s+/g, "");
  let binary: string;
  try {
    binary = atob(cleaned);
  } catch {
    throw new Error("Preview payload was not valid file data.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function blobFromBase64(base64: string, contentType: string): Blob {
  const bytes = decodeBase64(base64);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: contentType || "application/octet-stream" });
}

export function isTextPreview(contentType: string, title: string): boolean {
  const mime = contentType.toLowerCase();
  const ext = title.includes(".") ? title.slice(title.lastIndexOf(".") + 1).toLowerCase() : "";
  if (mime.startsWith("text/")) return true;
  return ["txt", "md", "csv", "log"].includes(ext);
}
