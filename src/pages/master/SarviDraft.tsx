import { Copy, Mail, MessageCircle, MessageSquare, Send } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/primitives";
import { t } from "@/i18n";

/** DEV-000265 (gap 9): a draft Sarvi wrote (`sarvi-draft` fence, one JSON line). */
export type SarviDraftData = { kind: "email" | "whatsapp" | "sms" | "message"; to: string; subject: string; body: string };

export function parseDraft(json: string): SarviDraftData | null {
  try {
    const d = JSON.parse(json) as Partial<SarviDraftData>;
    if (typeof d.body !== "string" || !d.body) return null;
    const kind = d.kind === "email" || d.kind === "whatsapp" || d.kind === "sms" ? d.kind : "message";
    return { kind, to: typeof d.to === "string" ? d.to : "", subject: typeof d.subject === "string" ? d.subject : "", body: d.body };
  } catch {
    return null;
  }
}

/** The address that opens the owner's own app with the draft filled in (nothing is sent from Core). */
export function draftHref(d: SarviDraftData): string | null {
  const enc = encodeURIComponent;
  if (d.kind === "email") return `mailto:${d.to.split(/[,;\s]+/).filter(Boolean).map(enc).join(",")}?${d.subject ? `subject=${enc(d.subject)}&` : ""}body=${enc(d.body)}`;
  const digits = d.to.replace(/\D/g, "");
  if (d.kind === "whatsapp") return digits ? `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${enc(d.body)}` : `https://wa.me/?text=${enc(d.body)}`;
  if (d.kind === "sms") return `sms:${digits}?body=${enc(d.body)}`;
  return null;
}

/**
 * DEV-000265 (gap 9): a draft card, as Claude shows a draft to send: who it goes to, the subject, the message
 * (editable), Copy, and "Open in Mail / WhatsApp / Messages", which fills the owner's app. The owner sends it there.
 */
export function SarviDraftCard({ draft }: { draft: SarviDraftData }) {
  const [body, setBody] = useState(draft.body);
  const d = { ...draft, body };
  const href = draftHref(d);
  const Icon = d.kind === "email" ? Mail : d.kind === "whatsapp" ? MessageCircle : MessageSquare;
  const label = t(`ceo.draft.kind.${d.kind}`);
  const copy = async () => {
    await navigator.clipboard.writeText(d.kind === "email" && d.subject ? `${d.subject}\n\n${body}` : body);
    toast.success(t("ceo.doc.copied"));
  };
  return (
    <div className="rounded-xl border border-border bg-surface-1 p-3">
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 text-accent" />
        {label}
      </div>
      <dl className="mb-2 space-y-0.5 text-xs text-muted">
        <div className="flex gap-1">
          <dt>{t("ceo.draft.to")}</dt>
          <dd className="min-w-0 break-all text-text">{d.to || t("ceo.draft.noTo")}</dd>
        </div>
        {d.subject && (
          <div className="flex gap-1">
            <dt>{t("ceo.draft.subject")}</dt>
            <dd className="min-w-0 text-text">{d.subject}</dd>
          </div>
        )}
      </dl>
      <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={Math.min(14, Math.max(3, body.split("\n").length + 1))} className="w-full resize-y rounded-lg border border-border bg-surface-2 p-2 text-sm leading-relaxed" aria-label={label} />
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-muted">{t("ceo.draft.note")}</span>
        <Button variant="secondary" size="sm" onClick={() => void copy()}>
          <Copy className="size-4" />
          {t("act.copy")}
        </Button>
        {href && (
          <Button size="sm" onClick={() => window.open(href, d.kind === "whatsapp" ? "_blank" : "_self", "noopener")}>
            <Send className="size-4" />
            {t(`ceo.draft.open.${d.kind}`)}
          </Button>
        )}
      </div>
    </div>
  );
}
