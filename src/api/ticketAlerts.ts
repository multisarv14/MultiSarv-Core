import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { callCore } from "@/lib/firebase";

/** DEV-000226: which ticket events notify the owner. Same keys as core/functions/src/ownerAlerts.ts (and the phone app). */
export const ALERT_EVENTS = [
  { key: "ready", label: "Ready for Approval", hint: "A ticket is ready for your review, with what changed." },
  { key: "live", label: "Live", hint: "A ticket or its web release went live." },
  { key: "apk", label: "APK ready / failed", hint: "The APK build finished, or failed (with the reason)." },
  { key: "closed", label: "Closed", hint: "A ticket was closed." },
  { key: "blocked", label: "Hold / blocked", hint: "A ticket is on Hold, Sarvi is stuck, or Make Live stopped (with the reason)." },
] as const;
export type AlertKey = (typeof ALERT_EVENTS)[number]["key"];
export type AlertPrefs = Record<AlertKey, boolean>;

const KEY = ["ticketAlerts"];

export function useTicketAlerts() {
  return useQuery({ queryKey: KEY, queryFn: async () => (await callCore<{ prefs: AlertPrefs }>("getTicketAlerts", {})).prefs });
}

export function useSetTicketAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { event: AlertKey; on: boolean }) => (await callCore<{ prefs: AlertPrefs }>("setTicketAlerts", v)).prefs,
    onSuccess: (prefs) => qc.setQueryData(KEY, prefs),
  });
}
