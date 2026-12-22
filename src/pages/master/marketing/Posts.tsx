import { AlertTriangle, Check, Eye, Pencil, Plus, Sparkles, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import {
  DEFAULT_BRAND,
  PLATFORMS,
  TOPICS,
  approvePost,
  contentProblems,
  createPost,
  deletePost,
  unapprovePost,
  updatePost,
  useMarketingPosts,
  type MarketingPost,
  type Platform,
  type PostInput,
  type PostTopic,
} from "@/api/marketing";
import { EmptyState, Badge, Button, Card, Input, Label, Segmented, Select, Skeleton, Textarea } from "@/components/ui/primitives";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { rise } from "@/components/ui/motion";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { MULTISARV_PROJECT, useProjects } from "@/context/projects";
import { useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";
import { dateTime } from "@/lib/format";

import { PLATFORM_ICON, PLATFORM_LABEL, PostImage } from "./shared";

type Tab = "upcoming" | "posted" | "failed";

const TOPIC_LABEL: Record<PostTopic, string> = { company: "Company", technology: "Technology", tips: "Tips", internships: "Internships" };

function PlatformChips({ list }: { list: Platform[] }) {
  return (
    <span className="inline-flex gap-1.5">
      {list.map((p) => {
        const Icon = PLATFORM_ICON[p];
        return <Icon key={p} className="size-3.5 text-muted" aria-label={PLATFORM_LABEL[p]} />;
      })}
    </span>
  );
}

/** Preview = how the post will look: template image + caption. */
function PostPreview({ post }: { post: Pick<PostInput, "headline" | "text" | "topic" | "platforms"> }) {
  return (
    <div className="mx-auto max-w-sm space-y-3">
      <PostImage headline={post.headline} topic={post.topic} />
      <p className="text-sm whitespace-pre-wrap">{post.text || "Your caption appears here."}</p>
      <PlatformChips list={post.platforms} />
    </div>
  );
}

function Editor({ post, onClose }: { post: MarketingPost | null; onClose: () => void }) {
  const me = useAdmin();
  const projects = useProjects();
  const [form, setForm] = useState<PostInput>({
    platforms: post?.platforms ?? ["facebook", "instagram", "linkedin"],
    topic: post?.topic ?? "company",
    brand: post?.brand ?? DEFAULT_BRAND,
    headline: post?.headline ?? "",
    text: post?.text ?? "",
  });
  const [saving, setSaving] = useState(false);
  const problems = contentProblems(`${form.headline}\n${form.text}`);
  const valid = form.headline.trim().length > 0 && form.text.trim().length > 0 && form.platforms.length > 0;

  const toggle = (p: Platform) =>
    setForm((f) => ({ ...f, platforms: f.platforms.includes(p) ? f.platforms.filter((x) => x !== p) : [...f.platforms, p] }));

  const save = async () => {
    setSaving(true);
    try {
      const clean = { ...form, headline: form.headline.trim(), text: form.text.trim() };
      if (post) await updatePost(post.id, clean);
      else await createPost(clean, me.uid);
      toast.success(post ? "Saved — approve it again before it can be posted" : "Draft created");
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={post ? "Edit post" : "New draft post"}
      description="Saved as a draft. Nothing is posted until you approve it."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} disabled={!valid} onClick={save}>
            Save draft
          </Button>
        </>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-4">
          <div>
            <Label>Brand / project</Label>
            <Select value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })}>
              <option value={DEFAULT_BRAND}>MultiSarv (company)</option>
              {projects
                .filter((p) => p.id !== MULTISARV_PROJECT.id && p.id !== DEFAULT_BRAND)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label>Topic</Label>
            <Select value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value as PostTopic })}>
              {TOPICS.map((t) => (
                <option key={t} value={t}>
                  {TOPIC_LABEL[t]}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label hint="Shown on the image">Headline</Label>
            <Input value={form.headline} maxLength={90} onChange={(e) => setForm({ ...form, headline: e.target.value })} />
          </div>
          <div>
            <Label>Caption</Label>
            <Textarea className="min-h-32" value={form.text} maxLength={1500} onChange={(e) => setForm({ ...form, text: e.target.value })} />
          </div>
          <div>
            <Label>Platforms</Label>
            <div className="flex flex-wrap gap-2">
              {PLATFORMS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => toggle(p)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${form.platforms.includes(p) ? "border-accent bg-accent/10 text-accent" : "border-border text-muted"}`}
                >
                  {PLATFORM_LABEL[p]}
                </button>
              ))}
            </div>
          </div>
          {problems.length > 0 && (
            <div className="flex gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <ul className="list-disc pl-4">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-[11px] text-muted">Rules: no product name, founder name or phone number; no invented claims, numbers or clients. Stay with company, technology, tips and internships.</p>
        </div>
        <PostPreview post={form} />
      </div>
    </Modal>
  );
}

/** Marketing → Posts. Upcoming (preview / edit / approve / delete), Posted, Failed with the reason. */
export function MarketingPosts() {
  const me = useAdmin();
  const { posts, error } = useMarketingPosts();
  const [tab, setTab] = useState<Tab>("upcoming");
  const [editing, setEditing] = useState<MarketingPost | "new" | null>(null);
  const [previewing, setPreviewing] = useState<MarketingPost | null>(null);
  const [deleting, setDeleting] = useState<MarketingPost | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (id: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(id);
    try {
      await fn();
      toast.success(ok);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const all = posts ?? [];
  const groups: Record<Tab, MarketingPost[]> = {
    upcoming: all.filter((p) => p.status === "draft" || p.status === "approved"),
    posted: all.filter((p) => p.status === "posted"),
    failed: all.filter((p) => p.status === "failed"),
  };
  const list = groups[tab];

  return (
    <>
      <PageHeader
        title="Posts"
        description="Review every post here. Nothing goes out until you approve it."
        actions={
          <>
            <Button icon={<Sparkles className="size-4" />} disabled title="Available in phase 2">
              Generate this week's posts
            </Button>
            <Button variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing("new")}>
              New draft
            </Button>
          </>
        }
      />

      <Segmented
        className="mb-4"
        value={tab}
        onChange={setTab}
        options={[
          { value: "upcoming", label: "Upcoming", count: groups.upcoming.length },
          { value: "posted", label: "Posted", count: groups.posted.length },
          { value: "failed", label: "Failed", count: groups.failed.length },
        ]}
      />

      {error ? (
        <ErrorState error={error} />
      ) : !posts ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : list.length === 0 ? (
        <EmptyState title={tab === "upcoming" ? "No upcoming posts" : tab === "posted" ? "Nothing posted yet" : "No failed posts"} description={tab === "upcoming" ? "Create a draft to see how a post will look." : undefined} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.map((p, i) => {
            const problems = contentProblems(`${p.headline}\n${p.text}`);
            return (
              <Card key={p.id} className="animate-rise flex flex-col gap-3 p-4" style={rise(i % 6)}>
                <PostImage headline={p.headline} topic={p.topic} />
                <p className="line-clamp-4 text-sm whitespace-pre-wrap">{p.text}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <PlatformChips list={p.platforms} />
                  <Badge tone="violet">{TOPIC_LABEL[p.topic]}</Badge>
                  {p.status === "draft" && <Badge tone="amber" dot>Needs approval</Badge>}
                  {p.status === "approved" && <Badge tone="green" dot>Approved</Badge>}
                  {p.status === "posted" && <Badge tone="green" dot>Posted {dateTime(p.postedAt)}</Badge>}
                  {p.status === "failed" && <Badge tone="red" dot>Failed</Badge>}
                </div>
                {p.status === "failed" && <p className="rounded-lg bg-rose-500/10 p-2 text-xs text-rose-600 dark:text-rose-400">Reason: {p.failReason || "Not reported"}</p>}
                {problems.length > 0 && p.status !== "posted" && <p className="text-xs text-amber-600">⚠ {problems.join("; ")}</p>}
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button size="sm" icon={<Eye className="size-3.5" />} onClick={() => setPreviewing(p)}>
                    Preview
                  </Button>
                  {tab === "upcoming" && (
                    <>
                      <Button size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(p)}>
                        Edit
                      </Button>
                      {p.status === "draft" ? (
                        <Button
                          size="sm"
                          variant="success"
                          icon={<Check className="size-3.5" />}
                          loading={busy === p.id}
                          disabled={problems.length > 0}
                          title={problems.length ? "Fix the content issues first" : undefined}
                          onClick={() => run(p.id, () => approvePost(p.id, me.uid), "Approved")}
                        >
                          Approve
                        </Button>
                      ) : (
                        <Button size="sm" icon={<Undo2 className="size-3.5" />} loading={busy === p.id} onClick={() => run(p.id, () => unapprovePost(p.id), "Moved back to draft")}>
                          Withdraw approval
                        </Button>
                      )}
                    </>
                  )}
                  {tab !== "posted" && (
                    <Button size="sm" variant="ghost" className="text-rose-500" icon={<Trash2 className="size-3.5" />} onClick={() => setDeleting(p)}>
                      Delete
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {editing && <Editor post={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      <Modal open={!!previewing} onClose={() => setPreviewing(null)} title="Post preview" description="How this post will look when published.">
        {previewing && <PostPreview post={previewing} />}
      </Modal>
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete this post?"
        description="This removes it from the queue. It cannot be undone."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          const p = deleting!;
          setDeleting(null);
          run(p.id, () => deletePost(p.id), "Deleted");
        }}
      />
    </>
  );
}
