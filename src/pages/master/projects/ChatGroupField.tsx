/** DEV-000245: Edit project → "Chat group". Picks only; nothing is linked until the form is saved. */
import type { useProjectChatGroup } from "@/api/projectChat";
import { suggestedGroup } from "@/api/projectChat";
import { Button, Label, Select } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";

/** Value of the "Create chat group" option (a chat id never starts with "+"). */
export const NEW_GROUP = "+new";

export function ChatGroupField({
  query,
  names,
  value,
  onChange,
  disabled,
}: {
  query: ReturnType<typeof useProjectChatGroup>;
  /** Project name and id — the name match for the suggestion. */
  names: string[];
  /** `null` = not touched (the linked group stays). `""` = no group. */
  value: string | null;
  onChange: (v: string) => void;
  disabled: boolean;
}) {
  const { data, error } = query;
  const linked = data?.linked ?? null;
  const options = data?.options ?? [];
  const selected = value ?? linked?.chatId ?? "";
  // The linked group is listed even when the user is not one of its members.
  const list = linked && !options.some((o) => o.chatId === linked.chatId) ? [{ ...linked, taken: false, takenBy: null }, ...options] : options;
  const suggestion = !linked && !selected ? suggestedGroup(options, ...names) : undefined;

  return (
    <div className="mt-4">
      <Label hint={error ? <span className="text-rose-500">{errorMessage(error)}</span> : !data ? t("projects.chatGroup.loading") : undefined}>
        {t("projects.chatGroup.label")}
      </Label>
      <Select value={selected} onChange={(e) => onChange(e.target.value)} disabled={disabled || !data} aria-label={t("projects.chatGroup.label")}>
        <option value="">{t("projects.chatGroup.none")}</option>
        {data && !linked && <option value={NEW_GROUP}>{t("projects.chatGroup.create")}</option>}
        {list.map((o) => (
          <option key={o.chatId} value={o.chatId} disabled={o.taken}>
            {o.name}
            {o.taken ? ` — ${o.takenBy ? t("projects.chatGroup.takenBy", { name: o.takenBy }) : t("projects.chatGroup.takenOther")}` : ""}
          </option>
        ))}
      </Select>
      {suggestion && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-muted">{t("projects.chatGroup.suggested", { name: suggestion.name })}</span>
          <Button variant="ghost" onClick={() => onChange(suggestion.chatId)} disabled={disabled}>
            {t("projects.chatGroup.use")}
          </Button>
        </div>
      )}
      <p className="mt-1.5 text-[11px] text-muted">{t(selected === NEW_GROUP ? "projects.chatGroup.createHint" : "projects.chatGroup.hint")}</p>
    </div>
  );
}
