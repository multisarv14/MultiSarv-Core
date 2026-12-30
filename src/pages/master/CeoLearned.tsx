import { ArrowLeft, ChevronDown, GraduationCap, MessageSquarePlus, Pencil, Pin, Plus, Trash2, Undo2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  addCeoLesson,
  addCeoMemory,
  addSarviChatRule,
  clearCeoTopic,
  deleteCeoLesson,
  deleteCeoMemory,
  deleteSarviChatRule,
  editCeoLesson,
  editCeoMemory,
  editSarviChatRule,
  learnCeoNow,
  pinCeoLesson,
  setCeoTopic,
  undoCeoTidy,
  useCeoLearning,
  useCeoLessons,
  useCeoMemory,
  useCeoProjects,
  useCeoTasks,
  useSarviChatRules,
  type CeoKind,
  type CeoLesson,
  type CeoMemory,
  type CeoProject,
  type SarviChatRule,
  type TopicStatus,
} from "@/api/ceo";
import { PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, Input, Segmented, Select, Skeleton, Textarea, type Tone } from "@/components/ui/primitives";
import { isMaster, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { ProjectLogo } from "@/components/ProjectMark";
import { errorMessage } from "@/lib/firebase";
import { dateTime } from "@/lib/format";
import { KIND_LABEL, projectLearning, STATUS_LABEL, TOPICS, type ProjectLearning, type TopicState } from "@/lib/ceoLearning";
import { cn } from "@/lib/utils";

// UI copy on this page is English by the CEO's request.

const STATUS_TONE: Record<TopicStatus, Tone> = { known: "green", partial: "amber", unknown: "neutral" };
const BAR: Record<TopicStatus, string> = { known: "bg-emerald-500", partial: "bg-amber-500", unknown: "bg-border" };
type Tab = "projects" | "plan" | "you" | "company";

/** DEV-000231: what Sarvi knows is changed by Master only; others with Sarvi access read it (and may start "Learn now"). */
function useMaster() {
  return isMaster(useAdmin());
}

/** Runs an action with a spinner key and a toast on error. */
function useAct() {
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (key: string, fn: () => Promise<unknown>, done?: () => void) => {
    setBusy(key);
    try {
      await fn();
      done?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };
  return { busy, act };
}

export function CeoLearned() {
  const projects = useCeoProjects();
  const tasks = useCeoTasks(500);
  const learning = useCeoLearning((projects ?? []).map((p) => p.id));
  const [tab, setTab] = useState<Tab>("projects");

  const all: ProjectLearning[] | null =
    projects && tasks && learning.ready ? projects.map((p) => projectLearning(p, learning.lessons[p.id] ?? [], learning.notes[p.id] ?? [], tasks)) : null;

  return (
    <>
      <PageHeader
        title={t("ceo.lessons.title")}
        description="Everything Sarvi knows about your projects, the company and you. Correct or delete anything that is wrong."
        actions={
          <Link to="/ceo">
            <Button variant="ghost" icon={<ArrowLeft className="size-4" />}>
              Back to Sarvi
            </Button>
          </Link>
        }
      />
      <Segmented<Tab>
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "projects", label: "Projects" },
          { value: "plan", label: "Learning plan" },
          { value: "you", label: "About you" },
          { value: "company", label: "About MultiSarv" },
        ]}
      />
      {tab === "projects" && <ProjectsTab all={all} />}
      {tab === "plan" && <PlanTab all={all} />}
      {tab === "you" && <AboutTab about="you" />}
      {tab === "company" && <AboutTab about="company" all={all} />}
    </>
  );
}

// ── Projects ──────────────────────────────────────────────────────────

function ProjectsTab({ all }: { all: ProjectLearning[] | null }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!all) return <Skeleton className="h-40" />;
  if (!all.length) return <p className="text-sm text-muted">No projects yet. Add one in Sarvi first.</p>;
  const avg = Math.round(all.reduce((s, x) => s + x.percent, 0) / all.length);
  return (
    <div className="space-y-3">
      <Card className="p-4 text-sm">
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium">Overall</span>
          <span className="text-lg font-semibold tabular">{avg}%</span>
        </div>
        <p className="mt-1 text-xs text-muted">
          Average of the {all.length} projects below. Per project: (known × 1 + partial × 0.5) ÷ {TOPICS.length} topics. Open a project to see every topic and why it got its status.
        </p>
      </Card>
      {all.map((x) => (
        <ProjectCard key={x.project.id} x={x} open={open === x.project.id} toggle={() => setOpen(open === x.project.id ? null : x.project.id)} />
      ))}
    </div>
  );
}

function ProjectCard({ x, open, toggle }: { x: ProjectLearning; open: boolean; toggle: () => void }) {
  const p = x.project;
  return (
    <Card className="overflow-hidden">
      <button className="flex w-full items-center gap-3 p-4 text-left" onClick={toggle} aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <ProjectLogo projectId={p.id} name={p.name} size="sm" />
            <span className="truncate font-medium">{p.name}</span>
            <span className="text-xs text-muted">
              {x.known} known · {x.partial} partial · {x.unknown} unknown
            </span>
          </div>
          <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${x.percent}% learned`}>
            {x.states.map((s) => (
              <span key={s.topic.id} className={cn("h-full flex-1 border-r border-surface last:border-0", s.status === "unknown" ? "bg-transparent" : BAR[s.status], s.status === "partial" && "opacity-60")} />
            ))}
          </div>
        </div>
        <span className="text-xl font-semibold tabular">{x.percent}%</span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted transition", open && "rotate-180")} />
      </button>
      {open && <ProjectBody x={x} />}
    </Card>
  );
}

function ProjectBody({ x }: { x: ProjectLearning }) {
  const p = x.project;
  const lessons = useCeoLessons(p.id);
  const [topic, setTopic] = useState<TopicState | null>(null);
  const master = useMaster();
  return (
    <div className="space-y-5 border-t border-border p-4">
      <div className="rounded-lg bg-surface-2 p-3 text-xs text-muted">
        <p className="font-medium text-text">How {x.percent}% is calculated</p>
        <p className="mt-1">
          Known = 1 point, partial = 0.5, unknown = 0. ({x.known} × 1 + {x.partial} × 0.5) ÷ {x.states.length} topics = {x.percent}%.
        </p>
        <p className="mt-1">
          A topic is <b>known</b> with 2+ recorded items, <b>partial</b> with 1 item or one visible piece of evidence (connected repo, deploy targets, project summary), <b>unknown</b> otherwise. You can override any topic.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">Gaps: topics that are partial or unknown. Learn now = Sarvi reads the repo. Answer = you tell Sarvi.</p>
        <LearnAll project={p} states={x.states} />
      </div>

      <ul className="divide-y divide-border rounded-lg border border-border">
        {x.states.map((s) => (
          <li key={s.topic.id} className="flex items-start gap-3 px-3 py-2.5 text-sm">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{s.topic.label}</span>
                <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
              </div>
              <p className="text-xs text-muted">{s.reason}</p>
              {s.note?.note && <p className="mt-0.5 text-xs">{s.note.note}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              <GapActions project={p} s={s} />
              {master && (
                <Button size="sm" variant="ghost" aria-label={`Correct ${s.topic.label}`} title="Correct this status" onClick={() => setTopic(s)}>
                  <Pencil className="size-4" />
                </Button>
              )}
              {master && s.note && <DeleteNote projectId={p.id} s={s} />}
            </div>
          </li>
        ))}
      </ul>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Lessons, facts and rules</h3>
        <LessonList projectId={p.id} lessons={lessons} withTopic />
      </div>
      {topic && <TopicModal projectId={p.id} s={topic} onClose={() => setTopic(null)} />}
    </div>
  );
}

// ── Gap actions: Learn now / Answer / Delete ──────────────────────────

/** Topics Sarvi can read from a repo. "Pending work" and "Rules" come from chats and feedback, not from code. */
const LEARNABLE = (s: TopicState) => s.status !== "known" && s.topic.id !== "pending" && s.topic.id !== "rules";

/** Cost shown before a Learn run: only what Claude reported for earlier Learn runs — never an estimate. */
function LearnDialog({ project, topics, onClose }: { project: CeoProject; topics: TopicState[]; onClose: () => void }) {
  const tasks = useCeoTasks(300);
  const navigate = useNavigate();
  const { busy, act } = useAct();
  const runs = (tasks ?? []).filter((x) => x.kind === "learn" && x.costUsd != null);
  const avg = runs.length ? runs.reduce((a, x) => a + (x.costUsd ?? 0), 0) / runs.length : null;
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={`Learn now: ${project.name}`}
      confirmLabel="Start learning"
      loading={busy === "learn"}
      description={
        <span className="block space-y-2 text-left">
          <span className="block">Sarvi will read the {project.name} repo (read-only) for: {topics.map((s) => s.topic.label).join(", ")}. No code is changed and nothing is deployed.</span>
          <span className="block font-medium">
            Expected cost:{" "}
            {!tasks
              ? "checking…"
              : avg != null
                ? `about $${avg.toFixed(2)} per run (average of ${runs.length} earlier Learn run${runs.length > 1 ? "s" : ""}, as reported by Claude)`
                : "Not reported — no earlier Learn run has reported a cost yet"}
          </span>
          <span className="block text-xs">It uses your Claude plan limit. The result shows up in Sarvi chat and on this page.</span>
        </span>
      }
      onConfirm={() =>
        act(
          "learn",
          async () => {
            const r = await learnCeoNow(project.id, topics.map((s) => s.topic.id));
            toast.success("Sarvi is learning — opening the chat");
            onClose();
            navigate(`/ceo?task=${r.id}`);
          },
        )
      }
    />
  );
}

function LearnAll({ project, states }: { project: CeoProject; states: TopicState[] }) {
  const [open, setOpen] = useState(false);
  const gaps = states.filter(LEARNABLE);
  if (!gaps.length) return null;
  return (
    <>
      <Button size="sm" variant="secondary" icon={<GraduationCap className="size-4" />} onClick={() => setOpen(true)}>
        Learn all gaps ({gaps.length})
      </Button>
      {open && <LearnDialog project={project} topics={gaps} onClose={() => setOpen(false)} />}
    </>
  );
}

/** "Learn now" + "Answer" for one gap (partial / unknown topic). */
function GapActions({ project, s }: { project: CeoProject; s: TopicState }) {
  const [modal, setModal] = useState<"learn" | "answer" | null>(null);
  const master = useMaster();
  if (s.status === "known") return null;
  return (
    <>
      {LEARNABLE(s) && (
        <Button size="sm" variant="secondary" icon={<GraduationCap className="size-4" />} onClick={() => setModal("learn")}>
          Learn now
        </Button>
      )}
      {master && (
        <Button size="sm" variant="secondary" icon={<MessageSquarePlus className="size-4" />} onClick={() => setModal("answer")}>
          Answer
        </Button>
      )}
      {modal === "learn" && <LearnDialog project={project} topics={[s]} onClose={() => setModal(null)} />}
      {modal === "answer" && <AnswerModal project={project} s={s} onClose={() => setModal(null)} />}
    </>
  );
}

/** You type the missing information; it is saved as a fact tagged to this topic (2 facts = known). */
function AnswerModal({ project, s, onClose }: { project: CeoProject; s: TopicState; onClose: () => void }) {
  const [text, setText] = useState("");
  const { busy, act } = useAct();
  return (
    <Modal
      open
      onClose={onClose}
      title={`Answer: ${s.topic.label} — ${project.name}`}
      description={s.note?.needs ?? s.topic.needs}
      footer={
        <Button
          variant="primary"
          loading={busy === "save"}
          disabled={text.trim().length < 3}
          onClick={() => act("save", () => addCeoLesson(project.id, text.trim(), "fact", s.topic.id), () => (toast.success("Saved — Sarvi will use this"), onClose()))}
        >
          Save answer
        </Button>
      }
    >
      <div className="space-y-2 text-sm">
        <Textarea rows={4} value={text} maxLength={300} autoFocus placeholder="Type the missing information (no passwords or keys)" onChange={(e) => setText(e.target.value)} />
        <p className="text-xs text-muted">Saved as a fact under “{s.topic.label}”. You can edit or delete it below under “Lessons, facts and rules”.</p>
      </div>
    </Modal>
  );
}

/** Removes the topic status you set by hand — goes back to the automatic status. */
function DeleteNote({ projectId, s }: { projectId: string; s: TopicState }) {
  const [open, setOpen] = useState(false);
  const { busy, act } = useAct();
  return (
    <>
      <Button size="sm" variant="ghost" aria-label={`Delete your setting for ${s.topic.label}`} title="Delete your setting (back to automatic)" onClick={() => setOpen(true)}>
        <Trash2 className="size-4" />
      </Button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        onConfirm={() => act("del", () => clearCeoTopic(projectId, s.topic.id), () => setOpen(false))}
        title={`Delete your setting for ${s.topic.label}?`}
        description="The status goes back to automatic. Recorded facts are not deleted."
        confirmLabel="Delete"
        tone="danger"
        loading={busy === "del"}
      />
    </>
  );
}

function TopicModal({ projectId, s, onClose }: { projectId: string; s: TopicState; onClose: () => void }) {
  const [status, setStatus] = useState<TopicStatus>(s.status);
  const [note, setNote] = useState(s.note?.note ?? "");
  const [nextStep, setNextStep] = useState(s.note?.nextStep ?? "");
  const [needs, setNeeds] = useState(s.note?.needs ?? "");
  const { busy, act } = useAct();
  return (
    <Modal
      open
      onClose={onClose}
      title={`Correct: ${s.topic.label}`}
      description="Your setting replaces the automatic status. Never write passwords or keys here."
      footer={
        <>
          {s.note && (
            <Button variant="ghost" loading={busy === "clear"} onClick={() => act("clear", () => clearCeoTopic(projectId, s.topic.id), onClose)}>
              Back to automatic
            </Button>
          )}
          <Button variant="primary" loading={busy === "save"} onClick={() => act("save", () => setCeoTopic(projectId, s.topic.id, { status, note, nextStep, needs }), onClose)}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm">
        <label className="block space-y-1 font-medium">
          Status
          <Select value={status} onChange={(e) => setStatus(e.target.value as TopicStatus)}>
            {(["known", "partial", "unknown"] as const).map((v) => (
              <option key={v} value={v}>
                {STATUS_LABEL[v]}
              </option>
            ))}
          </Select>
        </label>
        <label className="block space-y-1 font-medium">
          What Sarvi knows (optional)
          <Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </label>
        <label className="block space-y-1 font-medium">
          Next step (optional)
          <Input value={nextStep} maxLength={300} placeholder={s.topic.next} onChange={(e) => setNextStep(e.target.value)} />
        </label>
        <label className="block space-y-1 font-medium">
          What Sarvi needs from you (optional)
          <Input value={needs} maxLength={300} placeholder={s.topic.needs} onChange={(e) => setNeeds(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}

// ── Lessons list (project or global) ──────────────────────────────────

const kindTone: Record<CeoKind, Tone> = { lesson: "blue", fact: "cyan", rule: "violet" };

function LessonList({ projectId, lessons, withTopic }: { projectId: string | null; lessons: CeoLesson[] | null; withTopic?: boolean }) {
  const { busy, act } = useAct();
  const [edit, setEdit] = useState<CeoLesson | null>(null);
  const [del, setDel] = useState<CeoLesson | null>(null);
  const [text, setText] = useState("");
  const [kind, setKind] = useState<CeoKind>("fact");
  const [topic, setTopic] = useState("");
  const master = useMaster();
  // Active = in Sarvi's prompt. Removed = merged or replaced by the tidy step: shown below, one click to undo.
  const active = lessons?.filter((l) => !l.removed) ?? null;
  const removed = lessons?.filter((l) => l.removed) ?? [];
  const batches = [...new Set(removed.map((l) => l.tidyBatch).filter((b): b is string => !!b))];

  return (
    <div className="space-y-3">
      {!active ? (
        <Skeleton className="h-16" />
      ) : !active.length ? (
        <p className="text-sm text-muted">Nothing recorded yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {[...active.filter((l) => l.pinned), ...active.filter((l) => !l.pinned)].map((l) => (
            <li key={l.id} className="flex items-start gap-2 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="break-words">{l.text}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                  <Badge tone={kindTone[l.kind]}>{KIND_LABEL[l.kind]}</Badge>
                  {l.pinned && <Badge tone="amber">Pinned</Badge>}
                  {l.source === "tidy" && <Badge>Merged</Badge>}
                  {withTopic && l.topic && <Badge>{TOPICS.find((x) => x.id === l.topic)?.label ?? l.topic}</Badge>}
                  <Source l={l} />
                  <span>{dateTime(l.createdAt)}</span>
                </p>
              </div>
              {master && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={l.pinned ? "Unpin" : "Pin"}
                    title={l.pinned ? "Unpin — Sarvi may merge or drop it when tidying" : "Pin — Sarvi always gets this lesson"}
                    loading={busy === `pin-${l.id}`}
                    onClick={() => act(`pin-${l.id}`, () => pinCeoLesson(projectId, l.id, !l.pinned))}
                  >
                    <Pin className={cn("size-4", l.pinned && "fill-current text-amber-500")} />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Edit" title="Edit" onClick={() => setEdit(l)}>
                    <Pencil className="size-4" />
                  </Button>
                  <Button size="sm" variant="ghost" aria-label="Delete" title="Delete" onClick={() => setDel(l)}>
                    <Trash2 className="size-4" />
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {removed.length > 0 && (
        <details className="rounded-lg border border-border text-sm">
          <summary className="cursor-pointer px-3 py-2 font-medium">Tidied up ({removed.length}) — merged or replaced, no longer sent to Sarvi</summary>
          <div className="space-y-3 border-t border-border px-3 py-2">
            {batches.map((b) => {
              const items = removed.filter((l) => l.tidyBatch === b);
              return (
                <div key={b} className="space-y-1">
                  <ul className="space-y-1">
                    {items.map((l) => (
                      <li key={l.id}>
                        <p className="break-words text-muted line-through">{l.text}</p>
                        <p className="text-xs text-muted">{l.removedReason ?? "Removed"}</p>
                      </li>
                    ))}
                  </ul>
                  {master && (
                    <Button size="sm" variant="secondary" loading={busy === `undo-${b}`} icon={<Undo2 className="size-4" />} onClick={() => act(`undo-${b}`, () => undoCeoTidy(projectId, b), () => toast.success("Tidy undone"))}>
                      Undo this tidy
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </details>
      )}
      <form
        className={cn("flex flex-wrap gap-2", !master && "hidden")}
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim().length >= 3) act("add", () => addCeoLesson(projectId, text.trim(), kind, topic || null), () => setText(""));
        }}
      >
        <Input className="min-w-0 flex-1 basis-full sm:basis-64" value={text} maxLength={300} placeholder="Add something Sarvi should know (no passwords or keys)" onChange={(e) => setText(e.target.value)} />
        <Select className="w-28" value={kind} onChange={(e) => setKind(e.target.value as CeoKind)} aria-label="Type">
          <option value="fact">Fact</option>
          <option value="rule">Rule</option>
          <option value="lesson">Lesson</option>
        </Select>
        {withTopic && (
          <Select className="w-36" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic">
            <option value="">No topic</option>
            {TOPICS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        )}
        <Button type="submit" variant="secondary" loading={busy === "add"} disabled={text.trim().length < 3} icon={<Plus className="size-4" />}>
          Add
        </Button>
      </form>
      {edit && <EditLesson projectId={projectId} l={edit} withTopic={withTopic} onClose={() => setEdit(null)} />}
      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={() => del && act(del.id, () => deleteCeoLesson(projectId, del.id), () => setDel(null))}
        title="Delete this item?"
        description={del?.text}
        confirmLabel="Delete"
        tone="danger"
        loading={!!del && busy === del.id}
      />
    </div>
  );
}

export function Source({ l }: { l: Pick<CeoLesson, "source"> }) {
  if (!l.source) return <span>Source unknown</span>;
  if (l.source === "manual") return <span>Added by you</span>;
  // Not task ids: written by the runner and by its tidy step, so there is no chat to open.
  if (l.source === "runner") return <span>Added by the runner</span>;
  if (l.source === "tidy") return <span>Merged by tidy</span>;
  return (
    <Link className="text-accent hover:underline" to={`/ceo?task=${l.source}`}>
      Learned from a chat
    </Link>
  );
}

function EditLesson({ projectId, l, withTopic, onClose }: { projectId: string | null; l: CeoLesson; withTopic?: boolean; onClose: () => void }) {
  const [text, setText] = useState(l.text);
  const [kind, setKind] = useState<CeoKind>(l.kind);
  const [topic, setTopic] = useState(l.topic ?? "");
  const { busy, act } = useAct();
  return (
    <Modal
      open
      onClose={onClose}
      title="Correct this item"
      description="Never write passwords or keys here."
      footer={
        <Button variant="primary" loading={busy === "save"} disabled={text.trim().length < 3} onClick={() => act("save", () => editCeoLesson(projectId, l.id, text.trim(), kind, topic || null), onClose)}>
          Save
        </Button>
      }
    >
      <div className="space-y-3 text-sm">
        <Textarea rows={4} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
        <Select value={kind} onChange={(e) => setKind(e.target.value as CeoKind)} aria-label="Type">
          <option value="fact">Fact</option>
          <option value="rule">Rule</option>
          <option value="lesson">Lesson</option>
        </Select>
        {withTopic && (
          <Select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic">
            <option value="">No topic</option>
            {TOPICS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        )}
      </div>
    </Modal>
  );
}

// ── Learning plan ─────────────────────────────────────────────────────

function PlanTab({ all }: { all: ProjectLearning[] | null }) {
  if (!all) return <Skeleton className="h-40" />;
  const todo = all.map((x) => ({ x, rows: x.states.filter((s) => s.status !== "known") })).filter((r) => r.rows.length);
  if (!todo.length) return <p className="text-sm text-muted">Every topic of every project is known.</p>;
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">Only topics that are partial or unknown. "Next step" and "Needs from you" are defaults unless you set your own on the Projects tab.</p>
      {todo.map(({ x, rows }) => (
        <Card key={x.project.id} className="p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-medium">
              <ProjectLogo projectId={x.project.id} name={x.project.name} size="sm" />
              {x.project.name}
            </span>
            <span className="flex items-center gap-2">
              <LearnAll project={x.project} states={x.states} />
              <span className="text-sm tabular text-muted">{x.percent}% learned</span>
            </span>
          </div>
          <ul className="space-y-3">
            {rows.map((s) => (
              <li key={s.topic.id} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex items-center gap-2">
                  <span className="font-medium">{s.topic.label}</span>
                  <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABEL[s.status]}</Badge>
                </div>
                <Line label="Why">{s.topic.why}</Line>
                <Line label="Next step">{s.note?.nextStep ?? s.topic.next}</Line>
                <Line label="Needs from you">{s.note?.needs ?? s.topic.needs}</Line>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <GapActions project={x.project} s={s} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <p className="mt-1.5 text-xs">
    <span className="font-medium text-muted">{label}: </span>
    {children}
  </p>
);

// ── About you / About MultiSarv ───────────────────────────────────────

function AboutTab({ about, all }: { about: "you" | "company"; all?: ProjectLearning[] | null }) {
  const memory = useCeoMemory();
  const global = useCeoLessons(null);
  const { busy, act } = useAct();
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<CeoMemory | null>(null);
  const [del, setDel] = useState<CeoMemory | null>(null);
  const mine = memory?.filter((m) => m.about === about) ?? null;
  const you = about === "you";
  const master = useMaster();

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted">
        {you
          ? "What Sarvi understands about you and how you like work done."
          : "What Sarvi understands about the whole company and how the projects relate."}{" "}
        Nothing is added here automatically — only what you or Sarvi's learning wrote below.
      </p>

      {!you && all && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Projects Sarvi knows ({all.length})</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {all.map((x) => (
              <li key={x.project.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <ProjectLogo projectId={x.project.id} name={x.project.name} size="sm" />
                  <span className="min-w-0">
                    <span className="font-medium">{x.project.name}</span>
                    <span className="block truncate text-xs text-muted">
                      {x.project.type} · {x.project.github ?? "no repo"}
                    </span>
                  </span>
                </span>
                <span className="text-sm tabular text-muted">{x.percent}%</span>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs text-muted">Read from the project list. How the projects relate is not recorded until you or Sarvi add it below.</p>
        </section>
      )}

      <section>
        <h3 className="mb-2 text-sm font-semibold">{you ? "Notes about you" : "Notes about MultiSarv and how projects relate"}</h3>
        {!mine ? (
          <Skeleton className="h-16" />
        ) : !mine.length ? (
          <p className="text-sm text-muted">Nothing recorded yet.</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {mine.map((m) => (
              <li key={m.id} className="flex items-start gap-2 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="break-words">{m.text}</p>
                  <p className="mt-1 text-xs text-muted">Added by you · {dateTime(m.createdAt)}</p>
                </div>
                {master && (
                  <>
                    <Button size="sm" variant="ghost" aria-label="Edit" title="Edit" onClick={() => setEdit(m)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button size="sm" variant="ghost" aria-label="Delete" title="Delete" onClick={() => setDel(m)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <form
          className={cn("mt-3 flex gap-2", !master && "hidden")}
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length >= 3) act("add", () => addCeoMemory(about, text.trim()), () => setText(""));
          }}
        >
          <Input value={text} maxLength={300} placeholder={you ? "e.g. I prefer short replies in Marathi" : "e.g. MultiSarv Core manages access for all projects"} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" variant="secondary" loading={busy === "add"} disabled={text.trim().length < 3} icon={<Plus className="size-4" />}>
            Add
          </Button>
        </form>
      </section>

      {you && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">Preferences learned from your feedback (all projects)</h3>
          <LessonList projectId={null} lessons={global} />
        </section>
      )}

      {you && master && <ChatRules />}

      {edit && <EditMemory m={edit} onClose={() => setEdit(null)} />}
      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={() => del && act(del.id, () => deleteCeoMemory(del.about, del.id), () => setDel(null))}
        title="Delete this note?"
        description={del?.text}
        confirmLabel="Delete"
        tone="danger"
        loading={!!del && busy === del.id}
      />
    </div>
  );
}

function EditMemory({ m, onClose }: { m: CeoMemory; onClose: () => void }) {
  const [text, setText] = useState(m.text);
  const { busy, act } = useAct();
  return (
    <Modal
      open
      onClose={onClose}
      title="Correct this note"
      description="Never write passwords or keys here."
      footer={
        <Button variant="primary" loading={busy === "save"} disabled={text.trim().length < 3} onClick={() => act("save", () => editCeoMemory(m.about, m.id, text.trim()), onClose)}>
          Save
        </Button>
      }
    >
      <Textarea rows={4} value={text} maxLength={300} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}

/** DEV-000261: rules taught in chat ("remember this" in Core Chat or on the Sarvi page). Master's own; Master only. */
function ChatRules() {
  const rules = useSarviChatRules();
  const { busy, act } = useAct();
  const [text, setText] = useState("");
  const [edit, setEdit] = useState<SarviChatRule | null>(null);
  const [del, setDel] = useState<SarviChatRule | null>(null);
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">Rules you gave Sarvi in chat</h3>
      <p className="mb-2 text-xs text-muted">Saved when you tell Sarvi "remember this" in Core Chat or on the Sarvi page. Sarvi follows them in both chats and in its work. Up to 30.</p>
      {!rules ? (
        <Skeleton className="h-16" />
      ) : !rules.length ? (
        <p className="text-sm text-muted">Nothing saved yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rules.map((r) => (
            <li key={r.id} className="flex items-start gap-2 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <p className="break-words">{r.text}</p>
                <p className="mt-1 text-xs text-muted">Told in chat · {dateTime(r.at)}</p>
              </div>
              <Button size="sm" variant="ghost" aria-label="Edit" title="Edit" onClick={() => setEdit(r)}>
                <Pencil className="size-4" />
              </Button>
              <Button size="sm" variant="ghost" aria-label="Delete" title="Delete" onClick={() => setDel(r)}>
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim().length >= 3) act("add", () => addSarviChatRule(text.trim()), () => setText(""));
        }}
      >
        <Input value={text} maxLength={400} placeholder="e.g. Always run the tests before saying it is done" onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="secondary" loading={busy === "add"} disabled={text.trim().length < 3} icon={<Plus className="size-4" />}>
          Add
        </Button>
      </form>
      {edit && <EditChatRule r={edit} onClose={() => setEdit(null)} />}
      <ConfirmDialog
        open={!!del}
        onClose={() => setDel(null)}
        onConfirm={() => del && act(del.id, () => deleteSarviChatRule(del.id), () => setDel(null))}
        title="Delete this rule?"
        description={del?.text}
        confirmLabel="Delete"
        tone="danger"
        loading={!!del && busy === del.id}
      />
    </section>
  );
}

function EditChatRule({ r, onClose }: { r: SarviChatRule; onClose: () => void }) {
  const [text, setText] = useState(r.text);
  const { busy, act } = useAct();
  return (
    <Modal
      open
      onClose={onClose}
      title="Correct this rule"
      description="Never write passwords or keys here."
      footer={
        <Button variant="primary" loading={busy === "save"} disabled={text.trim().length < 3} onClick={() => act("save", () => editSarviChatRule(r.id, text.trim()), onClose)}>
          Save
        </Button>
      }
    >
      <Textarea rows={4} value={text} maxLength={400} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}
