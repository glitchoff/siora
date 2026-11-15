"use client";

/**
 * The "hide my photo" avatar.
 *
 * A deliberate choice rather than a blank circle: an empty avatar reads as a
 * broken image, and someone who has just hidden their face should not be shown
 * something that looks like a failure. Inline SVG so it stays crisp at 16px in
 * the sidebar and tints with the surrounding text colour.
 */
export function GummyBearAvatar({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Gummy bear avatar"
      role="img"
    >
      {/* body */}
      <path
        d="M16 6.5c4.6 0 8 3.2 8 7.6 0 3.3-1.9 5.6-4.2 6.6v3.1c0 1.2-1 2.2-2.2 2.2h-3.2c-1.2 0-2.2-1-2.2-2.2v-3.1C9.9 19.7 8 17.4 8 14.1 8 9.7 11.4 6.5 16 6.5Z"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeOpacity="0.55"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      {/* ears */}
      <circle cx="10.6" cy="8.6" r="2.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.2" />
      <circle cx="21.4" cy="8.6" r="2.5" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1.2" />
      {/* eyes */}
      <circle cx="13.4" cy="14" r="1.15" fill="currentColor" fillOpacity="0.75" />
      <circle cx="18.6" cy="14" r="1.15" fill="currentColor" fillOpacity="0.75" />
      {/* snout + smile */}
      <ellipse cx="16" cy="17.6" rx="2.6" ry="2.1" fill="currentColor" fillOpacity="0.16" />
      <path
        d="M16 18.4v1.1m0 0c-.7 0-1.3-.4-1.5-1m1.5 1c.7 0 1.3-.4 1.5-1"
        stroke="currentColor"
        strokeOpacity="0.6"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      {/* nose */}
      <ellipse cx="16" cy="16.9" rx="0.9" ry="0.7" fill="currentColor" fillOpacity="0.55" />
    </svg>
  );
}
