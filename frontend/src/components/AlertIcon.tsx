import { TriangleAlert } from "lucide-react";

/**
 * The app's one warning sign: service messages, lifts out, line faults.
 * Tinted and drawn like the map-style icons. The -700 amber keeps the strokes
 * >=3:1 on the menu's grey and the travel page's paper. With a `label` it is
 * read out; without one the text or button around it says what is wrong.
 */
export function AlertIcon({ size = 14, className = "", label }: { size?: number; className?: string; label?: string }) {
  return (
    <TriangleAlert
      size={size}
      strokeWidth={2.25}
      fill="currentColor"
      fillOpacity={0.22}
      className={`shrink-0 text-amber-700 dark:text-amber-400 ${className}`}
      data-alert-icon=""
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    />
  );
}
