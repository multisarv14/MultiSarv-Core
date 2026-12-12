/** Indian Standard Time (Asia/Kolkata) — every time shown to the CEO is IST, e.g. "14 Dec 2026, 3:30 pm IST". */
export function istDateTime(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute} ${String(p.dayPeriod).toLowerCase()} IST`;
}
