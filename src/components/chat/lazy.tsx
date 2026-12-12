import { lazy, Suspense } from "react";

/**
 * Chat dock ani call layer (emoji picker, media, calls engine sobat) motha code ahe — shell dislyavar lagech
 * vegla chunk mhanun yeto, pahilya load chya main bundle madhe nahi.
 */
const Dock = lazy(() => import("./ChatDock").then((m) => ({ default: m.ChatDock })));
const Calls = lazy(() => import("./calls").then((m) => ({ default: m.CallLayer })));

export function ChatDock() {
  return (
    <Suspense fallback={null}>
      <Dock />
    </Suspense>
  );
}

export function CallLayer() {
  return (
    <Suspense fallback={null}>
      <Calls />
    </Suspense>
  );
}
