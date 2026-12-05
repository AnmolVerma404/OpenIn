import { useId } from "react";
import { cn } from "@/lib/utils";

export interface OpenInLogoProps {
  className?: string;
}

/**
 * Custom OpenIn "Launch Folder" brand mark (obsidian slate squircle,
 * crisp folder glyph, and electric blue-to-cyan diagonal launch arrow).
 */
export function OpenInLogo({ className }: OpenInLogoProps) {
  const uid = useId().replace(/:/g, "");
  const bgId = `openin-bg-${uid}`;
  const rimId = `openin-rim-${uid}`;
  const arrowId = `openin-arrow-${uid}`;
  const maskId = `openin-mask-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1024 1024"
      fill="none"
      aria-hidden="true"
      data-testid="openin-logo"
      className={cn("size-7 shrink-0", className)}
    >
      <defs>
        <linearGradient
          id={bgId}
          x1="512"
          y1="64"
          x2="512"
          y2="960"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#3F4756" />
          <stop offset="48%" stopColor="#262B36" />
          <stop offset="100%" stopColor="#171A22" />
        </linearGradient>
        <linearGradient
          id={rimId}
          x1="512"
          y1="64"
          x2="512"
          y2="960"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#C8D2E3" stopOpacity="0.65" />
          <stop offset="35%" stopColor="#8B96AA" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#6B7588" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient
          id={arrowId}
          x1="440"
          y1="585"
          x2="770"
          y2="255"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#1570FF" />
          <stop offset="55%" stopColor="#0EA5FF" />
          <stop offset="100%" stopColor="#00E5FF" />
        </linearGradient>
        <mask id={maskId}>
          <rect x="0" y="0" width="1024" height="1024" fill="white" />
          <path
            d="M 465 559 L 690 334"
            stroke="black"
            strokeWidth="156"
            strokeLinecap="square"
          />
          <polygon points="525,255 860,180 820,540" fill="black" />
        </mask>
      </defs>

      <rect
        x="64"
        y="64"
        width="896"
        height="896"
        rx="208"
        ry="208"
        fill={`url(#${bgId})`}
      />
      <rect
        x="70"
        y="70"
        width="884"
        height="884"
        rx="202"
        ry="202"
        stroke={`url(#${rimId})`}
        strokeWidth="12"
      />
      <path
        d="M 272 288 L 404 288 C 424 288 438 296 450 312 L 484 358 L 708 358 C 744 358 768 382 768 418 L 768 692 C 768 728 744 752 708 752 L 272 752 C 236 752 212 728 212 692 L 212 348 C 212 312 236 288 272 288 Z"
        fill="#FFFFFF"
        mask={`url(#${maskId})`}
      />
      <path
        d="M 476 548 L 672 352"
        stroke={`url(#${arrowId})`}
        strokeWidth="76"
        strokeLinecap="butt"
      />
      <polygon
        points="584,274 794,230 750,440"
        fill={`url(#${arrowId})`}
      />
    </svg>
  );
}
