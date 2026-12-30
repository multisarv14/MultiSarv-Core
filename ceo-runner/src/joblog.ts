/**
 * DEV-000232: the repo stays public (CEO's decision), so anyone may read its GitHub job logs. Sarvi's replies, commands,
 * command output and key characters are never printed there. They stay on the ticket / task (Firestore), which only admins can read.
 */

/**
 * One safe line for a failed step: error type, code and the runner's own code lines. The message is left out (it can
 * hold a command or a reply), except for a numeric code — those are Firestore / gRPC server errors.
 */
export function errorLine(e: unknown): string {
  if (!(e instanceof Error)) return "unknown error";
  const code = (e as { code?: unknown }).code;
  const shownCode = typeof code === "number" || (typeof code === "string" && /^[\w/.-]{1,60}$/.test(code)) ? ` code=${code}` : "";
  const message = typeof code === "number" ? ` ${e.message.split("\n")[0].slice(0, 300)}` : "";
  // Only the lines after the message: command output inside a message can look like a stack line.
  const at = e.message ? (e.stack ?? "").indexOf(e.message) : -1;
  const frames = at < 0 ? [] : (e.stack ?? "").slice(at + e.message.length).split("\n").filter((l) => /^\s+at .*ceo-runner\//.test(l));
  return [`${e.name}${shownCode}${message}`, ...frames.slice(0, 3)].join("\n");
}

export function logError(where: string, e: unknown): void {
  console.error(`✘ ${where}: ${errorLine(e)}`);
}

/** An error nothing caught would be printed by Node with its full message — print the safe line instead. */
export function guardJobLog(): void {
  for (const event of ["uncaughtException", "unhandledRejection"] as const) {
    process.on(event, (e: unknown) => {
      logError(event, e);
      process.exit(1);
    });
  }
}
