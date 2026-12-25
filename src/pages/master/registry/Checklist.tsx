import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { dayDate, linkChatGroup, setChecklistItem, useRegChecklist, useRegRefresh, type ChecklistItem, type ChecklistProject, type ChecklistStatus } from "@/api/registry";
import { ProjectLogo } from "@/components/ProjectMark";
import { ErrorState } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, Input, Select, type Tone } from "@/components/ui/primitives";
import { isSuper, useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";

const STATUS: Record<ChecklistStatus, { label: string; tone: Tone }> = {
  done: { label: "Done", tone: "green" },
  missing: { label: "Missing", tone: "red" },
  na: { label: "Not applicable", tone: "neutral" },
  notChecked: { label: "Not checked", tone: "amber" },
};

/** DEV-000244: one row per project; a click opens its full checklist. */
export function SetupChecklist() {
  const { data, isLoading, error, refetch } = useRegChecklist();
  const refresh = useRegRefresh();
  const canEdit = isSuper(useAdmin());
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ projectId: string; item: ChecklistItem } | null>(null);
  const [status, setStatus] = useState<"done" | "missing" | "na" | "">("done");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  /** Chat item only: a group id, "" (no link) or "na". */
  const [group, setGroup] = useState("");

  const project: ChecklistProject | undefined = data?.projects.find((p) => p.id === edit?.projectId);
  const isChat = edit?.item.key === "chat";

  const startEdit = (projectId: string, item: ChecklistItem) => {
    setStatus(item.manual?.status ?? "done");
    setNote(item.manual?.note ?? "");
    setGroup(item.manual?.status === "na" ? "na" : (data?.projects.find((p) => p.id === projectId)?.chatId ?? ""));
    setEdit({ projectId, item });
  };
  const save = async () => {
    if (!edit) return;
    setBusy(true);
    try {
      if (!isChat) await setChecklistItem(edit.projectId, edit.item.key, status, note);
      else if (group === "na") await setChecklistItem(edit.projectId, "chat", "na", note);
      else {
        if (edit.item.manual) await setChecklistItem(edit.projectId, "chat", "", "");
        // A link to a group this admin cannot list stays as it is unless another choice is made.
        if (group !== (project?.chatId ?? "")) await linkChatGroup(edit.projectId, group);
      }
      setEdit(null);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="mb-4">
      <CardHeader title="Setup checklist" subtitle="What is done and what is missing, per project" />
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <p className="px-4 pb-4 text-sm text-muted">Loading…</p>
      ) : (
        <ul className="divide-y divide-border">
          {data?.projects.map((p) => {
            const count = (s: ChecklistStatus) => p.items.filter((i) => i.status === s).length;
            const isOpen = open === p.id;
            return (
              <li key={p.id}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : p.id)} className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm hover:bg-surface-2">
                  {isOpen ? <ChevronDown className="size-4 shrink-0 text-muted" /> : <ChevronRight className="size-4 shrink-0 text-muted" />}
                  <ProjectLogo projectId={p.id} name={p.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.name}</span>
                    <span className="block text-xs text-muted">
                      <span className="text-emerald-600 dark:text-emerald-400">{count("done")} done</span> · <span className="text-rose-600 dark:text-rose-400">{count("missing")} missing</span> · {count("notChecked")} not checked
                      {count("na") > 0 && ` · ${count("na")} not applicable`}
                    </span>
                  </span>
                </button>
                {isOpen && (
                  <ul className="divide-y divide-border border-t border-border pl-4 sm:pl-10">
                    {p.items.map((i) => (
                      <li key={i.key} className="py-2.5 pr-4 text-sm">
                        <div className="flex items-center gap-2">
                          <span className="min-w-0 flex-1 font-medium">{i.label}</span>
                          <Badge tone={STATUS[i.status].tone} dot>
                            {STATUS[i.status].label}
                          </Badge>
                          {canEdit && (
                            <Button variant="ghost" size="sm" aria-label={`Edit ${i.label}`} title="Enter by hand" icon={<Pencil className="size-3.5" />} onClick={() => startEdit(p.id, i)} />
                          )}
                        </div>
                        <p className="text-xs break-words text-muted">{i.detail}</p>
                        {i.manual && (
                          <p className="text-[11px] text-muted">
                            Entered by {i.manual.byName}, {dayDate(i.manual.at)}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Modal
        open={!!edit}
        onClose={() => setEdit(null)}
        title={edit?.item.label ?? ""}
        description={isChat ? "Link this project's chat group. Groups you are in, or named like the project, are listed." : "Enter by hand what Core cannot read. It does not replace a Done found automatically, except “Not applicable”."}
        footer={
          <Button variant="primary" loading={busy} disabled={!isChat && status === "done" && !note.trim()} onClick={save}>
            Save
          </Button>
        }
      >
        {isChat ? (
          <Select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Chat group">
            <option value="">No linked group</option>
            {project?.chatId && !project.linkable.some((g) => g.id === project.chatId) && <option value={project.chatId}>Current linked group</option>}
            {project?.linkable.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.members})
              </option>
            ))}
            <option value="na">Not applicable</option>
          </Select>
        ) : (
        <div className="space-y-3">
          <Select value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
            <option value="done">Done</option>
            <option value="missing">Missing</option>
            <option value="na">Not applicable</option>
            {edit?.item.manual && <option value="">Remove hand entry (automatic only)</option>}
          </Select>
          {status !== "" && <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={status === "done" ? "What is it? e.g. page link (required)" : "Note (optional)"} />}
        </div>
        )}
      </Modal>
    </Card>
  );
}
