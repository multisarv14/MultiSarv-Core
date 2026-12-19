import { cn } from "@/lib/utils";

/**
 * The two product logos (DEV-000212), drawn from the company colours. Same drawings as `public/favicon.svg`
 * and the Flutter `Logo` / `SarviLogo` widgets (mobile/lib/app/theme.dart).
 *  - CoreLogo: 4-colour ring turning once in 6 s, centre dot pulsing gently — MultiSarv Core everywhere (menu,
 *    Projects, Home, Tickets). The still ring (`public/favicon.svg`, launcher icon) is the same drawing without motion.
 *  - SarviLogo: 4-petal star turning once in 8 s. Static when `animate` is off (small sizes) or the user
 *    prefers reduced motion (`motion-reduce` in index.css).
 */
export function CoreLogo({ className, animate = true }: { className?: string; animate?: boolean }) {
  return (
    <svg viewBox="260 30 90 90" aria-hidden className={cn("shrink-0", className)}>
      <circle cx="305" cy="75" r="45" fill="#FFFFFF" />
      <g fill="none" strokeWidth="9" className={animate ? "core-spin" : undefined}>
        <path d="M305 47 A28 28 0 0 1 333 75" stroke="#FA8C04" />
        <path d="M333 75 A28 28 0 0 1 305 103" stroke="#0078F7" />
        <path d="M305 103 A28 28 0 0 1 277 75" stroke="#ECB30F" />
        <path d="M277 75 A28 28 0 0 1 305 47" stroke="#07BFF1" />
      </g>
      <circle cx="305" cy="75" r="9" fill="#0049F1" className={animate ? "core-pulse" : undefined} />
    </svg>
  );
}

export function SarviLogo({ className, animate = true }: { className?: string; animate?: boolean }) {
  return (
    <svg viewBox="30 30 90 90" aria-hidden className={cn("shrink-0", className)}>
      <circle cx="75" cy="75" r="45" fill="#FFFFFF" />
      <g className={animate ? "sarvi-spin" : undefined}>
        <path d="M75 43 Q84 66 75 75 Q66 66 75 43Z" fill="#FA8C04" />
        <path d="M107 75 Q84 84 75 75 Q84 66 107 75Z" fill="#0078F7" />
        <path d="M75 107 Q66 84 75 75 Q84 84 75 107Z" fill="#ECB30F" />
        <path d="M43 75 Q66 66 75 75 Q66 84 43 75Z" fill="#07BFF1" />
      </g>
      <circle cx="75" cy="75" r="5" fill="#0049F1" />
    </svg>
  );
}

/** Menu / small-icon form of the Sarvi logo (fits the `icon` slot of nav items): static, sized by className. */
export const SarviNavIcon = ({ className }: { className?: string }) => <SarviLogo className={className} animate={false} />;
