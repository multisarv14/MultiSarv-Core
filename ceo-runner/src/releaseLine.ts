/**
 * DEV-000233: the closing lines of a deploy queue report. They say what the ticket will really show: the deploy never
 * closes a ticket, and it stays Approved while the website is still to release (core `onCeoTaskTicket`).
 */
export const releaseLines = (webPending: boolean, apkPending: boolean) =>
  [
    webPending ? 'The ticket stays Approved until "Web live" is done.' : "Nothing waits for the website — the ticket goes Live.",
    apkPending ? "A new APK is still to be built." : "",
  ].filter(Boolean);
