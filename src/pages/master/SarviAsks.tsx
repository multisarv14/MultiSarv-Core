import { useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { addTicketComment, isSarviTicket, type Ticket } from "@/api/tickets";
import { ProjectLogo } from "@/components/ProjectMark";
import { Badge, Button, Input } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";

/** One waiting question: what Sarvi asks, answered here. The answer is a ticket comment, same as on the ticket page. */
function Ask({ ticket }: { ticket: Ticket }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (answer: string) => {
    if (!answer.trim() || busy) return;
    setBusy(true);
    try {
      const res = await addTicketComment(ticket.id, answer.trim());
      setText("");
      // `ceo: false` = the comment is saved but it did not reach Sarvi.
      if ((res as { ceo?: boolean }).ceo) toast.success(t("tickets.sarvi.home.sent"));
      else toast.error(t("tickets.sarvi.home.saved"));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="space-y-2 px-3 py-3 sm:px-4">
      <Link to={`/${ticket.kind}-tickets/${ticket.id}`} className="flex items-center gap-1.5 text-sm font-semibold hover:text-accent">
        {ticket.projectId && <ProjectLogo projectId={ticket.projectId} name={ticket.projectId} size="xs" />}
        <span className="min-w-0 truncate">
          #{ticket.number} · {ticket.title}
        </span>
      </Link>
      {ticket.sarviAsk && <p className="max-h-32 overflow-y-auto text-xs break-words whitespace-pre-wrap text-muted">{ticket.sarviAsk}</p>}
      {isSarviTicket(ticket) && ticket.sarviAsk ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(text);
          }}
        >
          {ticket.sarviYesNo && (
            <>
              <Button type="button" size="sm" loading={busy} onClick={() => void send("yes")}>
                {t("tickets.sarvi.home.yes")}
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void send("no")}>
                {t("tickets.sarvi.home.no")}
              </Button>
            </>
          )}
          <Input className="min-w-0 flex-1" maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("tickets.sarvi.home.reply")} />
          <Button type="submit" size="sm" loading={busy} disabled={!text.trim()}>
            {t("tickets.sarvi.home.send")}
          </Button>
        </form>
      ) : (
        <Link to={`/${ticket.kind}-tickets/${ticket.id}`} className="text-xs text-accent">
          {t("tickets.sarvi.home.open")}
        </Link>
      )}
    </li>
  );
}

/** Home → everything Sarvi stopped for, across all projects, in one place. Hidden when nothing waits. */
export function SarviAsks({ tickets }: { tickets: Ticket[] }) {
  if (!tickets.length) return null;
  return (
    <section className="mb-6">
      <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">
        {t("tickets.sarvi.home.title")} <Badge tone="amber">{tickets.length}</Badge>
      </h2>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-amber-500/30 bg-amber-500/5">
        {tickets.map((x) => (
          <Ask key={x.id} ticket={x} />
        ))}
      </ul>
    </section>
  );
}
