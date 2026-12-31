import type { CSSProperties } from "react";
import { Eye, EyeClosed } from "lucide-react";

/**
 * Whether a line is drawn on the map: an open eye with the line's colour as
 * its iris, or an eye that has closed. Not a cross or a strike-through, which
 * on a metro site read as "not running". The dark (light) outline carries the
 * contrast, so yellow 54 works too. The eye blinks between the two, except
 * for visitors who asked for less motion. The button around it says the
 * state to screen readers.
 */
export function LineEye({ open, color }: { open: boolean; color: string }) {
  const lid = "absolute inset-0 transition duration-150 ease-out motion-reduce:transition-none";
  return (
    <span className="relative h-[18px] w-[18px] shrink-0" data-eye={open ? "open" : "closed"} aria-hidden>
      <Eye
        size={18}
        strokeWidth={2.25}
        style={{ "--iris": color } as CSSProperties}
        className={`${lid} text-gray-800 dark:text-gray-100 [&>circle]:fill-[var(--iris)] [&>circle]:stroke-[1.5] [&>circle]:[r:3.6px] ${open ? "" : "scale-y-0 opacity-0"}`}
      />
      <EyeClosed
        size={18}
        strokeWidth={2.25}
        className={`${lid} text-gray-500 dark:text-gray-400 ${open ? "-translate-y-0.5 opacity-0" : ""}`}
      />
    </span>
  );
}
