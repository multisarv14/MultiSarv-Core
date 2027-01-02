/**
 * DEV-000270: Founder Hub → Tech Associates — each associate's share of the company's monthly profit.
 * Profit = basic amount (before GST) received against invoices − Finance expenses, per month. A month with a loss
 * gives no share (never negative). Shown above the list of associates; numbers come from the server (finTechShares).
 */
import { useState } from "react";

import { fmtDate, inr, useTechShares } from "@/api/fin";
import { ErrorState } from "@/components/ui/data";
import { Card, Select, Skeleton } from "@/components/ui/primitives";

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

export function TechShares() {
  const q = useTechShares();
  const [month, setMonth] = useState("");
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (q.isLoading || !q.data) return <Skeleton className="mb-4 h-40 rounded-2xl" />;
  const { months, associates } = q.data;
  if (!associates.length) return null;
  const m = months.find((x) => x.month === month) ?? months[0];
  if (!m) return null;

  return (
    <Card className="mb-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Share of profit</p>
          <p className="text-[11px] text-muted">Basic amount received against invoices (before GST) minus expenses in Finance → Accounts.</p>
        </div>
        <Select className="h-8 w-auto text-xs" value={m.month} aria-label="Month" onChange={(e) => setMonth(e.target.value)}>
          {months.map((x) => (
            <option key={x.month} value={x.month}>
              {monthLabel(x.month)}
            </option>
          ))}
        </Select>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Num label="Revenue (basic)" value={m.revenue} />
        <Num label="Expenses" value={m.expenses} />
        <Num label={m.profit < 0 ? "Loss" : "Profit"} value={m.profit} tone={m.profit < 0 ? "text-rose-600" : ""} />
      </div>
      <div className="mt-3 divide-y divide-border rounded-xl border border-border">
        {associates.map((a) => {
          const row = a.months.find((x) => x.month === m.month);
          return (
            <div key={a.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <p className="min-w-0 flex-1 truncate font-medium">
                {a.name} <span className="text-muted">· {a.sharePercent}%</span>
              </p>
              <p className="text-right">
                <span className="font-semibold tabular">{row ? inr(row.share) : "Not active"}</span>
                <span className="block text-[11px] text-muted">Total so far {inr(a.total)}</span>
              </p>
            </div>
          );
        })}
      </div>
      {m.receipts.length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-muted">Receipts in {monthLabel(m.month)} ({m.receipts.length})</summary>
          <ul className="mt-1.5 space-y-1">
            {m.receipts.map((r) => (
              <li key={r.id} className="flex justify-between gap-2">
                <span>
                  {r.number} · {fmtDate(r.date)} · {r.invoiceNumber}
                </span>
                <span className="tabular">{inr(r.basic)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {m.profit < 0 && <p className="mt-2 text-[11px] text-muted">A month with a loss gives no share.</p>}
    </Card>
  );
}

function Num({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 px-2 py-2">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`text-sm font-semibold tabular ${tone}`}>{inr(value)}</p>
    </div>
  );
}
