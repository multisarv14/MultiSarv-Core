/**
 * DEV-000233: what may be logged when a reset mail is not sent. Never a secret, reset link, email address or full
 * number. Pure logic so it can be tested.
 */
export function safeError(e: unknown, secrets: string[] = []) {
  const err = (e ?? {}) as { name?: unknown; code?: unknown; responseCode?: unknown; command?: unknown; message?: unknown };
  let message = String(err.message ?? e);
  // A JSON parse error quotes its input, which here is a service account key.
  if (err.name === "SyntaxError") message = "invalid JSON (details hidden)";
  for (const s of secrets) if (s) message = message.split(s).join("[hidden]");
  message = message
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S+/gi, "[url]")
    .replace(/\S+@\S+/g, "[email]")
    .replace(/\d{10,}/g, "[number]")
    .slice(0, 300);
  // `reason`, not `message`: the logger writes its own `message` (the log title) over that field.
  return { name: err.name, code: err.code, responseCode: err.responseCode, command: err.command, reason: message };
}

/** The `SMTP_URL` value and its password (as written and decoded), to strip from error text. */
export function smtpSecrets(url: string): string[] {
  try {
    const { password } = new URL(url);
    return [url, password, decodeURIComponent(password)];
  } catch {
    return [url];
  }
}
