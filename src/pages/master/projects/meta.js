import { jsx as _jsx } from "react/jsx-runtime";
import { Badge } from "@/components/ui/primitives";
import { t } from "@/i18n";
const STATUS = {
    planning: { label: "projects.status.planning", tone: "blue" },
    rnd: { label: "projects.status.rnd", tone: "violet" },
    development: { label: "projects.status.development", tone: "cyan" },
    testing: { label: "projects.status.testing", tone: "neutral" },
    active: { label: "projects.status.active", tone: "green" },
    onHold: { label: "projects.status.onHold", tone: "amber" },
};
export const projectStatusLabel = (s) => t(STATUS[s].label);
export const projectTypeLabel = (s) => t(`projects.type.${s}`);
export function ProjectStatusBadge({ status }) {
    if (!status)
        return null;
    return (_jsx(Badge, { tone: STATUS[status].tone, dot: true, children: projectStatusLabel(status) }));
}
