import { useT } from "../i18n";
import { formatPlaceName } from "../format";
import { AnimatedTrain } from "../types";

/**
 * Tells screen readers which train the map follows (WCAG 4.1.3). Sighted
 * visitors see that from the train's card, whose text changes all the time
 * and so can't be a live region itself. Always mounted: readers may miss a
 * live region that arrives together with its text.
 */
export function FollowAnnouncer({ train }: { train: AnimatedTrain | undefined }) {
  const txt = useT();
  return (
    <div className="sr-only" role="status" aria-live="polite">
      {train && txt.followingTrain(train.line, formatPlaceName(train.headsign ?? ""))}
    </div>
  );
}
