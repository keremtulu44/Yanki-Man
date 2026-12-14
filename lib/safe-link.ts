/** Only ordinary web URLs may be opened from untrusted assistant content. */
export function safeWebUrl(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 2048 || /[\u0000-\u001f\u007f]/.test(input)) return null;
  try {
    const url = new URL(input);
    const host = url.hostname.toLowerCase();
    if (!['https:', 'http:'].includes(url.protocol) || !host.includes('.') || url.username || url.password) return null;
    if (/^(?:localhost|127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|169\.254\.|0\.)/.test(host) || host.endsWith('.local') || host.endsWith('.localhost')) return null;
    return url.toString();
  } catch { return null; }
}
