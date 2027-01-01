export function normalizeAssetPath(value) {
  const decoded = decodeURIComponent(String(value || "")).replace(/\\/g, "/");
  const parts = [];
  for (const part of decoded.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (parts.length) parts.pop();
      continue;
    }
    parts.push(part);
  }
  return parts.join("/");
}

export function localPathFromPreviewUrl(value, base = "https://igs-local.invalid/") {
  const url = new URL(value);
  const baseUrl = new URL(base);
  if (url.origin !== baseUrl.origin) return null;
  return normalizeAssetPath(url.pathname.replace(/^\/+/, ""));
}
