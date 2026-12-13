import { Play, Square } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { INTERVAL_OPTIONS, PLATFORMS, saveMarketingSettings, useMarketingSettings, type MarketingSettings } from "@/api/marketing";
import { PageHeader } from "@/components/ui/data";
import { rise } from "@/components/ui/motion";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, Select, Skeleton, Toggle } from "@/components/ui/primitives";
import { useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";

import { PLATFORM_ICON, PLATFORM_LABEL } from "./shared";

/** Marketing → Settings. Everything defaults to OFF; each change saves immediately. */
export function MarketingSettingsPage() {
  const me = useAdmin();
  const s = useMarketingSettings();
  const [busy, setBusy] = useState(false);
  const [confirmStart, setConfirmStart] = useState(false);

  if (!s) return (
    <>
      <PageHeader title="Marketing settings" />
      <Skeleton className="h-72 rounded-2xl" />
    </>
  );

  const save = async (next: MarketingSettings) => {
    setBusy(true);
    try {
      await saveMarketingSettings(next, me.uid);
      toast.success("Saved");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onCount = Number(s.autoPost) + PLATFORMS.filter((p) => s.platforms[p]).length;

  return (
    <>
      <PageHeader title="Marketing settings" description={`${onCount === 0 ? "All switches are OFF" : `${onCount} switch${onCount === 1 ? " is" : "es are"} ON`} — nothing is posted unless Auto Post is running. Phase 1 has no posting engine, so nothing is sent yet.`} />

      <div className="space-y-4">
        <Card className="animate-rise p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-sm font-semibold">
                Auto Post <Badge tone={s.autoPost ? "green" : "neutral"} dot>{s.autoPost ? "Running" : "Stopped"}</Badge>
              </p>
              <p className="mt-1 text-xs text-muted">Master switch. While stopped, nothing is posted or scheduled on any platform.</p>
            </div>
            {s.autoPost ? (
              <Button variant="danger" icon={<Square className="size-4" />} loading={busy} onClick={() => save({ ...s, autoPost: false })}>
                Stop Auto Post
              </Button>
            ) : (
              <Button variant="success" icon={<Play className="size-4" />} loading={busy} onClick={() => setConfirmStart(true)}>
                Start Auto Post
              </Button>
            )}
          </div>
        </Card>

        <Card className="animate-rise" style={rise(1)}>
          <CardHeader title="Platforms" subtitle="Each platform has its own switch. A platform also needs a connected account (phase 2)." />
          <div className="divide-y divide-border px-5 pb-2">
            {PLATFORMS.map((p) => {
              const Icon = PLATFORM_ICON[p];
              return (
                <div key={p} className="flex items-center justify-between gap-3 py-3">
                  <div className="flex items-center gap-3">
                    <Icon className="size-4 text-muted" />
                    <span className="text-sm">{PLATFORM_LABEL[p]}</span>
                    <Badge tone="neutral">Not connected</Badge>
                  </div>
                  <Toggle checked={s.platforms[p]} disabled={busy} onChange={(v) => save({ ...s, platforms: { ...s.platforms, [p]: v } })} />
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="animate-rise p-5" style={rise(2)}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Posting interval</p>
              <p className="mt-1 text-xs text-muted">Minimum gap between two posts on a platform. Default: every 3 hours.</p>
            </div>
            <Select className="w-44" value={s.intervalHours} disabled={busy} onChange={(e) => save({ ...s, intervalHours: Number(e.target.value) })}>
              {INTERVAL_OPTIONS.map((h) => (
                <option key={h} value={h}>
                  Every {h} {h === 1 ? "hour" : "hours"}
                </option>
              ))}
            </Select>
          </div>
        </Card>

        <Card className="animate-rise p-5" style={rise(3)}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold">Approve before posting</p>
              <p className="mt-1 text-xs text-muted">ON: a post goes out only after you approve it. Recommended.</p>
            </div>
            <Toggle checked={s.requireApproval} disabled={busy} onChange={(v) => save({ ...s, requireApproval: v })} />
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmStart}
        onClose={() => setConfirmStart(false)}
        title="Start Auto Post?"
        description="Posting will begin on the platforms you switched on, using the interval above. In this phase nothing is actually published."
        confirmLabel="Start"
        tone="success"
        onConfirm={() => {
          setConfirmStart(false);
          save({ ...s, autoPost: true });
        }}
      />
    </>
  );
}
