import { ArrowDown, Copy } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { t } from "@/i18n";
import { cn } from "@/lib/utils";

import { docIdOf, SarviDocLink } from "./SarviDoc";
import { parseDraft, SarviDraftCard } from "./SarviDraft";

/**
 * DEV-000263: Sarvi's replies as a chat app shows them — headings, lists, **bold**, *italic*, `code`, code blocks,
 * quotes and links — plus the small chat pieces (live elapsed time, "Jump to latest", Copy). Dependency-free and the
 * same rules as the mobile app (`mobile/lib/features/ceo/sarvi_markdown.dart`). Display only: stored text never changes.
 */

export type MdBlock = { kind: "h1" | "h2" | "h3" | "p" | "ul" | "ol" | "code" | "quote" | "hr" | "draft"; text: string; indent?: number; number?: string };
/** `link` = a web address (opens in a new tab); `app` = a same-app path (DEV-000265: a Sarvi task chat or a Dev ticket). */
export type MdSpan = { text: string; bold?: boolean; italic?: boolean; code?: boolean; link?: string; app?: string };

const ANSI = /(?:\x1B)?\[(?:\d{1,3}(?:;\d{1,3})*)?[mK]/g;
const FENCE = /^\s*```/;
const HEADING = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const BULLET = /^(\s*)[-*+•]\s+(.*)$/;
const NUMBERED = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;

/** Splits a reply into blocks. Single line breaks inside a paragraph are kept (Sarvi writes short lines). */
export function parseMarkdown(source: string): MdBlock[] {
  const lines = source.replace(ANSI, "").replace(/\r\n/g, "\n").split("\n");
  const out: MdBlock[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join("\n").trim() });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (FENCE.test(line)) {
      flush();
      const rest = line.trim().slice(3);
      // A fence on one line ("```text```") is a code block of its own.
      if (rest.endsWith("```") && rest.length > 3) {
        out.push({ kind: "code", text: rest.slice(0, -3).trim() });
        continue;
      }
      const code: string[] = [];
      for (i++; i < lines.length && !FENCE.test(lines[i]); i++) code.push(lines[i]);
      // DEV-000265 (gap 9): a draft Sarvi wrote is drawn as a card.
      out.push({ kind: rest.trim() === "sarvi-draft" ? "draft" : "code", text: code.join("\n").trimEnd() });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      out.push({ kind: `h${Math.min(h[1].length, 3)}` as MdBlock["kind"], text: h[2] });
      continue;
    }
    if (RULE.test(line)) {
      flush();
      out.push({ kind: "hr", text: "" });
      continue;
    }
    const q = QUOTE.exec(line);
    if (q) {
      flush();
      const last = out.at(-1);
      if (last?.kind === "quote" && i > 0 && QUOTE.test(lines[i - 1])) last.text += `\n${q[1]}`;
      else out.push({ kind: "quote", text: q[1] });
      continue;
    }
    const b = BULLET.exec(line);
    const n = b ? null : NUMBERED.exec(line);
    if (b || n) {
      flush();
      const indent = Math.min(Math.floor((b ?? n)![1].replace(/\t/g, "    ").length / 2), 3);
      out.push(b ? { kind: "ul", text: b[2], indent } : { kind: "ol", text: n![3], indent, number: n![2] });
      continue;
    }
    // An indented line right under a list item continues that item.
    const last = out.at(-1);
    if (!para.length && (last?.kind === "ul" || last?.kind === "ol") && /^\s{2,}/.test(line) && i > 0 && lines[i - 1].trim()) {
      last.text += `\n${line.trim()}`;
      continue;
    }
    para.push(line);
  }
  flush();
  return out;
}

// Order matters: code first (nothing inside it is read), then links, bold, italic, bare addresses, then the same-app
// paths (DEV-000265): "/ceo?task=<id>" and a Dev ticket id ("DEV-000123"). Only these two become in-app links.
const INLINE =
  /`([^`\n]+)`|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+|\/ceo\?task=[A-Za-z0-9_-]{1,64}|\/ceo\?doc=[A-Za-z0-9]{1,64})\)|\*\*(.+?)\*\*|__(.+?)__|(?<![\w*])\*(?![\s*])([^*\n]+?)\*(?![\w*])|(?<![\w_])_(?![\s_])([^_\n]+?)_(?![\w_])|(https?:\/\/[^\s<>()[\]]*[^\s<>()[\].,;:!?'"])|(?<![\w/=?&-])(\/ceo\?task=[A-Za-z0-9_-]{1,64})(?![\w-])|(?<![\w/-])(DEV-\d{3,8})(?![\w-])/g;

/** The in-app page of a Dev ticket id. */
export const ticketPath = (id: string) => `/dev-tickets/${id}`;

/** Inline marks of one block. Unpaired markers stay as written. */
export function parseInline(text: string, bold = false, italic = false): MdSpan[] {
  const out: MdSpan[] = [];
  let at = 0;
  const marks = { ...(bold && { bold }), ...(italic && { italic }) };
  const plain = (s: string) => s && out.push({ text: s, ...marks });
  for (const m of text.matchAll(INLINE)) {
    plain(text.slice(at, m.index));
    if (m[1] != null) out.push({ text: m[1], code: true, ...marks });
    else if (m[2] != null) out.push(m[3].startsWith("/") ? { text: m[2], app: m[3], ...marks } : { text: m[2], link: m[3], ...marks });
    else if (m[4] != null || m[5] != null) out.push(...parseInline(m[4] ?? m[5], true, italic));
    else if (m[6] != null || m[7] != null) out.push(...parseInline(m[6] ?? m[7], bold, true));
    else if (m[8] != null) out.push({ text: m[8], link: m[8], ...marks });
    else if (m[9] != null) out.push({ text: m[9], app: m[9], ...marks });
    else out.push({ text: m[10], app: ticketPath(m[10]), ...marks });
    at = m.index + m[0].length;
  }
  plain(text.slice(at));
  return out;
}

const plainInline = (s: string) =>
  parseInline(s)
    .map((x) => (x.link && x.link !== x.text ? `${x.text} (${x.link})` : x.text))
    .join("");

/** The plain text of a reply, for Copy (marks removed, line breaks kept). */
export function markdownPlain(source: string): string {
  let out = "";
  let last: MdBlock | null = null;
  for (const b of parseMarkdown(source)) {
    const list = b.kind === "ul" || b.kind === "ol";
    if (last) out += list && (last.kind === "ul" || last.kind === "ol") ? "\n" : "\n\n";
    const pad = "  ".repeat(b.indent ?? 0);
    out +=
      b.kind === "hr" ? "—" : b.kind === "ul" ? `${pad}• ${plainInline(b.text)}` : b.kind === "ol" ? `${pad}${b.number}. ${plainInline(b.text)}` : b.kind === "code" ? b.text : b.kind === "draft" ? (parseDraft(b.text)?.body ?? "") : plainInline(b.text);
    last = b;
  }
  return out;
}

/** DEV-000265: opens a same-app path in the app (no page reload); without it the link is a plain in-app address. */
type OnApp = ((path: string) => void) | undefined;

function Inline({ text, onApp }: { text: string; onApp?: OnApp }) {
  return (
    <>
      {parseInline(text).map((s, i) => {
        let node: ReactNode = s.code ? <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[0.92em]">{s.text}</code> : s.text;
        if (s.italic) node = <em>{node}</em>;
        if (s.bold) node = <strong className="font-semibold">{node}</strong>;
        if (s.link)
          node = (
            <a href={s.link} target="_blank" rel="noreferrer noopener" className="break-all text-accent underline underline-offset-2 hover:opacity-80">
              {node}
            </a>
          );
        else if (s.app && docIdOf(s.app)) node = <SarviDocLink id={docIdOf(s.app)!}>{node}</SarviDocLink>;
        else if (s.app) {
          const path = s.app;
          node = (
            <a
              href={path}
              onClick={(e) => {
                if (!onApp || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                onApp(path);
              }}
              className="font-medium text-accent underline underline-offset-2 hover:opacity-80"
            >
              {node}
            </a>
          );
        }
        return <span key={i}>{node}</span>;
      })}
    </>
  );
}

/** Copies [text] and says so. */
export function copyText(text: string) {
  navigator.clipboard?.writeText(text).then(
    () => toast.success(t("act.copied")),
    () => toast.error(t("ceo.copyFailed")),
  );
}

export function CopyButton({ text, label, className }: { text: string; label?: string; className?: string }) {
  const name = label ?? t("act.copy");
  return (
    <button
      type="button"
      onClick={() => copyText(text)}
      aria-label={name}
      title={name}
      className={cn("inline-flex size-7 items-center justify-center rounded-full text-muted transition hover:bg-surface-2 hover:text-text", className)}
    >
      <Copy className="size-3.5" />
    </button>
  );
}

/**
 * Renders a reply. Paragraph line breaks stay; long code scrolls sideways; links open in a new tab.
 * DEV-000265: a Sarvi task path or a Dev ticket id is tappable and opens in the app through `onApp`.
 */
export function SarviMarkdown({ text, className, onApp }: { text: string; className?: string; onApp?: OnApp }) {
  const blocks = parseMarkdown(text);
  return (
    <div className={cn("space-y-2 leading-relaxed break-words", className)}>
      {blocks.map((b, i) => {
        const key = `${i}-${b.kind}`;
        switch (b.kind) {
          case "h1":
          case "h2":
          case "h3":
            return (
              <p key={key} role="heading" aria-level={Number(b.kind[1]) + 2} className={cn("font-semibold", b.kind === "h1" ? "text-lg" : b.kind === "h2" ? "text-base" : "text-[15px]")}>
                <Inline text={b.text} onApp={onApp} />
              </p>
            );
          case "hr":
            return <hr key={key} className="border-border" />;
          case "draft": {
            const d = parseDraft(b.text);
            return d ? <SarviDraftCard key={key} draft={d} /> : null;
          }
          case "code":
            return (
              <div key={key} className="group relative">
                <pre className="overflow-x-auto rounded-lg bg-surface-2 p-2.5 pr-9 font-mono text-[11px] leading-relaxed">{b.text}</pre>
                <CopyButton text={b.text} label={t("ceo.copyCode")} className="absolute top-1 right-1" />
              </div>
            );
          case "quote":
            return (
              <blockquote key={key} className="border-l-[3px] border-border pl-3 whitespace-pre-wrap text-muted">
                <Inline text={b.text} onApp={onApp} />
              </blockquote>
            );
          case "ul":
          case "ol":
            return (
              <div key={key} className={cn("flex gap-2", (blocks[i - 1]?.kind === "ul" || blocks[i - 1]?.kind === "ol") && "-mt-1.5")} style={{ paddingLeft: `${(b.indent ?? 0) * 1.25}rem` }}>
                <span className={cn("shrink-0 text-muted", b.kind === "ol" ? "min-w-5" : "w-3")}>{b.kind === "ol" ? `${b.number}.` : b.indent ? "◦" : "•"}</span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap">
                  <Inline text={b.text} onApp={onApp} />
                </span>
              </div>
            );
          default:
            return (
              <p key={key} className="whitespace-pre-wrap">
                <Inline text={b.text} onApp={onApp} />
              </p>
            );
        }
      })}
    </div>
  );
}

/** `12s`, `2 min`, `1 h 5 min` — how long Sarvi has been on it. */
export function elapsedText(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** "[label] · 2 min", re-drawn every second. */
export function Ticking({ label, since }: { label: string; since: Date | null | undefined }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span aria-live="polite">
      {label}
      {since ? ` · ${elapsedText(Date.now() - since.getTime())}` : ""}
    </span>
  );
}

/** Round "↓" button over the bottom of the chat, shown when the owner has scrolled up. */
export function JumpToLatest({ visible, onClick }: { visible: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={t("ceo.jumpLatest")}
      title={t("ceo.jumpLatest")}
      tabIndex={visible ? 0 : -1}
      className={cn(
        "absolute bottom-3 left-1/2 z-10 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-border bg-surface text-text shadow-pop transition",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <ArrowDown className="size-4" />
    </button>
  );
}
