import { AtSign, Briefcase, Camera, PlayCircle, Users, type LucideIcon } from "lucide-react";

import { PLATFORM_LABEL, type Platform } from "@/api/marketing";
import { useCoreLogo } from "@/context/company";

export const PLATFORM_ICON: Record<Platform, LucideIcon> = {
  // lucide no longer ships brand logos, so generic icons stand in.
  facebook: Users,
  instagram: Camera,
  linkedin: Briefcase,
  youtube: PlayCircle,
  x: AtSign,
};

export { PLATFORM_LABEL };

/** Wrap text into at most `maxLines` lines of ~`width` characters (for the SVG image template). */
function wrap(text: string, width: number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if ((cur + " " + w).trim().length > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,2}$/, "…");
  }
  return lines;
}

/**
 * Post image made from our own template — MultiSarv logo, brand colours and the headline text.
 * Pure SVG drawn in the browser: no image API, no paid service.
 */
export function PostImage({ headline, topic }: { headline: string; topic: string }) {
  const logo = useCoreLogo();
  const lines = wrap(headline || "Your headline appears here", 22, 4);
  return (
    <svg viewBox="0 0 400 400" className="w-full rounded-xl" role="img" aria-label={headline}>
      <defs>
        <linearGradient id="mk-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6366f1" />
          <stop offset="1" stopColor="#06b6d4" />
        </linearGradient>
      </defs>
      <rect width="400" height="400" fill="url(#mk-bg)" />
      <circle cx="360" cy="40" r="120" fill="#fff" opacity="0.08" />
      <circle cx="30" cy="390" r="90" fill="#fff" opacity="0.08" />
      {/* Logo (same mark as the favicon) */}
      {logo ? (
        // The real MultiSarv Core logo (Settings → Company), not a generic mark.
        <>
          <rect x="28" y="28" width="48" height="48" rx="10" fill="#fff" />
          <image href={logo} x="32" y="32" width="40" height="40" preserveAspectRatio="xMidYMid meet" />
        </>
      ) : (
        <g transform="translate(28 28) scale(1.5)">
          <rect width="32" height="32" rx="8" fill="#fff" fillOpacity="0.18" />
          <path d="M8 22V10l8 7 8-7v12" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      )}
      <text x="88" y="62" fill="#fff" fontSize="22" fontWeight="700" fontFamily="system-ui, sans-serif">
        MultiSarv
      </text>
      <text x="28" y="130" fill="#fff" fontSize="13" fontWeight="600" letterSpacing="2" opacity="0.8" fontFamily="system-ui, sans-serif">
        {topic.toUpperCase()}
      </text>
      {lines.map((l, i) => (
        <text key={i} x="28" y={190 + i * 44} fill="#fff" fontSize="34" fontWeight="700" fontFamily="system-ui, sans-serif">
          {l}
        </text>
      ))}
    </svg>
  );
}
