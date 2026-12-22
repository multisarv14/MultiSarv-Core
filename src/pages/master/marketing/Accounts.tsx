import { Link2 } from "lucide-react";

import { PLATFORMS } from "@/api/marketing";
import { PageHeader } from "@/components/ui/data";
import { rise } from "@/components/ui/motion";
import { Badge, Button, Card } from "@/components/ui/primitives";

import { PLATFORM_ICON, PLATFORM_LABEL } from "./shared";

/** Marketing → Accounts. Phase 1: cards only — every account is "Not connected" and Connect is disabled. */
export function MarketingAccounts() {
  return (
    <>
      <PageHeader title="Accounts" description="Social accounts MultiSarv Core can post to. Nothing is connected or posted in this phase." />
      <div className="grid gap-4 sm:grid-cols-2">
        {PLATFORMS.map((p, i) => {
          const Icon = PLATFORM_ICON[p];
          return (
            <Card key={p} className="animate-rise p-5" style={rise(i)}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-accent/10 text-accent">
                    <Icon className="size-5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">{PLATFORM_LABEL[p]}</p>
                    <p className="text-xs text-muted">No account linked</p>
                  </div>
                </div>
                <Badge tone="neutral" dot>
                  Not connected
                </Badge>
              </div>
              <div className="mt-4 flex items-center justify-between gap-3">
                <p className="text-[11px] text-muted">Coming soon — connecting is not built yet.</p>
                <Button size="sm" variant="primary" icon={<Link2 className="size-3.5" />} disabled title="Coming soon">
                  Coming soon
                </Button>
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
