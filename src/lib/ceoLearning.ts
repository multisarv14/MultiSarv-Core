import type { CeoLesson, CeoProject, CeoTask, CeoTopicNote, TopicStatus } from "@/api/ceo";

/**
 * "What Sarvi learned" — per-project checklist. Nothing here is guessed: a topic's status comes from
 *  1. what the CEO set by hand (`ceoProjects/{id}/knowledge/{topic}`), else
 *  2. recorded items tagged to the topic (1 item = partial, 2+ = known), else
 *  3. a small, visible piece of evidence (see `evidence` below), else
 *  4. unknown.
 * Percentage = (known × 1 + partial × 0.5) ÷ number of topics.
 */
export interface Topic {
  id: string;
  label: string;
  /** What this topic means. */
  hint: string;
  /** Why Sarvi needs it (shown in the learning plan). */
  why: string;
  /** Default next step when nothing else is set. */
  next: string;
  /** Default thing Sarvi needs from the CEO. */
  needs: string;
}

export const TOPICS: Topic[] = [
  {
    id: "purpose",
    label: "Purpose",
    hint: "What the product is for",
    why: "Without the purpose, Sarvi cannot judge whether a change fits the product.",
    next: "Read the README and the first screens of the app, then write a 2-line purpose.",
    needs: "Tell Sarvi in one or two lines what this product is for.",
  },
  {
    id: "users",
    label: "Users",
    hint: "Who uses it and what roles exist",
    why: "UI and permission changes depend on who is using the screen.",
    next: "Read the roles / auth code and list the user types.",
    needs: "Tell Sarvi who uses it (customers, staff, admins) and which of them matter most.",
  },
  {
    id: "features",
    label: "Features",
    hint: "What it can do today",
    why: "Sarvi must know what already exists before adding or changing anything.",
    next: "List the pages / screens and the main action on each.",
    needs: "Point out the 3–5 features you care about most.",
  },
  {
    id: "code",
    label: "Code structure",
    hint: "Repo, folders, stack",
    why: "Knowing where code lives makes changes smaller and safer.",
    next: "Map the top-level folders, the stack and the entry points.",
    needs: "Nothing, unless the repo is private or split across several repos.",
  },
  {
    id: "database",
    label: "Database",
    hint: "Collections / tables and their rules",
    why: "Wrong data assumptions cause data bugs and wrong rules changes.",
    next: "Read the Firestore rules and the main collections used by the code.",
    needs: "Tell Sarvi which data is sensitive or must never be deleted.",
  },
  {
    id: "deploy",
    label: "Deploy",
    hint: "How it goes live: ticket Closed → merge → backend deploy → Web live → production APK",
    why: "A wrong deploy target can break production, and Sarvi must release in the right order.",
    next: "Read the deploy scripts and the Firebase / hosting config.",
    needs: "Confirm which Firebase project and targets are production, and which release steps this project has.",
  },
  {
    id: "rules",
    label: "Rules",
    hint: "Your preferences and corrections",
    why: "Rules stop the same mistake from being repeated.",
    next: "Keep learning from your feedback after each task.",
    needs: "Give feedback on finished work, or add a rule yourself.",
  },
  {
    id: "pending",
    label: "Pending work",
    hint: "What is open right now",
    why: "Sarvi should not start work that clashes with open tasks.",
    next: "Read from the command list (nothing to learn).",
    needs: "Nothing.",
  },
];

export type Basis = "you" | "items" | "evidence" | "none";

export interface TopicState {
  topic: Topic;
  status: TopicStatus;
  /** One line: why this status. */
  reason: string;
  basis: Basis;
  note: CeoTopicNote | null;
  items: CeoLesson[];
}

const OPEN = new Set(["routing", "needsProject", "working", "preview", "deploying", "releasing", "failed", "waitingLimit", "waitingYou"]);
/** Counts toward "Rules": lessons with no topic (the old, untagged ones) or tagged `rules`. */
const forTopic = (id: string, lessons: CeoLesson[]) =>
  lessons.filter((l) => !l.removed && (id === "rules" ? !l.topic || l.topic === "rules" : l.topic === id));

export function topicState(topic: Topic, p: CeoProject, lessons: CeoLesson[], notes: CeoTopicNote[], tasks: CeoTask[]): TopicState {
  const note = notes.find((n) => n.topic === topic.id) ?? null;
  const items = forTopic(topic.id, lessons);
  const mk = (status: TopicStatus, basis: Basis, reason: string): TopicState => ({ topic, status, reason, basis, note, items });

  if (note) return mk(note.status, "you", "Set by you");
  if (topic.id === "pending") {
    const open = tasks.filter((t) => t.projectId === p.id && OPEN.has(t.status)).length;
    return mk("known", "evidence", open ? `${open} open command${open > 1 ? "s" : ""} in Sarvi chat` : "No open commands in Sarvi chat");
  }
  if (items.length >= 2) return mk("known", "items", `${items.length} recorded items`);
  if (items.length === 1) return mk("partial", "items", "1 recorded item");
  if (topic.id === "purpose" && p.context.trim()) return mk("partial", "evidence", "Only the short project summary is stored");
  if (topic.id === "code" && p.github) return mk("partial", "evidence", `Repo ${p.github} is connected; structure not recorded`);
  if (topic.id === "deploy" && (p.web || p.mobile)) return mk("partial", "evidence", `Deploy targets set: ${[p.web && "web", p.mobile && "mobile"].filter(Boolean).join(", ")}; steps not recorded`);
  return mk("unknown", "none", "Nothing recorded yet");
}

export interface ProjectLearning {
  project: CeoProject;
  states: TopicState[];
  known: number;
  partial: number;
  unknown: number;
  /** 0–100, rounded. */
  percent: number;
}

export function projectLearning(p: CeoProject, lessons: CeoLesson[], notes: CeoTopicNote[], tasks: CeoTask[]): ProjectLearning {
  const states = TOPICS.map((t) => topicState(t, p, lessons, notes, tasks));
  const known = states.filter((s) => s.status === "known").length;
  const partial = states.filter((s) => s.status === "partial").length;
  return { project: p, states, known, partial, unknown: states.length - known - partial, percent: Math.round(((known + partial * 0.5) / states.length) * 100) };
}

export const STATUS_LABEL: Record<TopicStatus, string> = { known: "Known", partial: "Partial", unknown: "Unknown" };
export const KIND_LABEL = { lesson: "Lesson", fact: "Fact", rule: "Rule" } as const;
