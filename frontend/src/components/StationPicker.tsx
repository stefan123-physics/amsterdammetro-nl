import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Station } from "../types";
import { displayName } from "../data/network";
import { stepFree } from "../data/accessibility";
import { useMedia } from "../hooks/useMedia";
import { useT } from "../i18n";
import { LineBadge } from "./LineBadge";
import { NO_TRANSLATE } from "./Num";
import { StepFreeMark } from "./StepFree";

interface StationPickerProps {
  stations: Station[];
  colorOf: (line: string) => string;
  onPick: (station: Station) => void;
}

const FIELD =
  "min-h-11 w-full rounded-lg border border-gray-300 bg-white px-2.5 text-sm text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100";

/** The way to a station without pointing at the map. With a mouse, a native
 *  select: it works with any keyboard and screen reader. On a touch screen a
 *  list of our own: Android draws a select's options over the whole screen,
 *  without a way out other than picking a station. */
export function StationPicker({ stations, colorOf, onPick }: StationPickerProps) {
  const txt = useT();
  const touch = useMedia("(pointer: coarse)");
  const [open, setOpen] = useState(false);
  const sorted = [...stations].sort((a, b) => displayName(a.name).localeCompare(displayName(b.name), "nl"));

  if (touch) {
    return (
      <div className="mb-4">
        <span aria-hidden className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">{txt.pickStation}</span>
        <button
          id="station-picker"
          type="button"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={`flex items-center justify-between gap-2 text-left ${FIELD}`}
        >
          <span>{txt.pickStationPrompt}</span>
          <ChevronDown size={16} className="shrink-0 text-gray-500 dark:text-gray-400" aria-hidden />
        </button>
        {open && <StationDialog stations={sorted} colorOf={colorOf} onPick={onPick} onClosed={() => setOpen(false)} />}
      </div>
    );
  }

  return (
    <label className="mb-4 block">
      <span className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">{txt.pickStation}</span>
      <select
        id="station-picker"
        value=""
        onChange={(e) => {
          const s = stations.find((x) => x.name === e.target.value);
          if (s) onPick(s);
        }}
        className={`${FIELD} sm:min-h-9`}
      >
        <option value="" disabled>
          {txt.pickStationPrompt}
        </option>
        {sorted.map((s) => (
          // Station names and line numbers stay as on the signs.
          <option key={s.name} value={s.name} {...NO_TRANSLATE}>
            {/* Options hold text only, so the mark is the character;
                screen readers say "wheelchair symbol". */}
            {displayName(s.name)}{stepFree(s.name) === "yes" ? " ♿" : ""} ({s.lines.join(", ")})
          </option>
        ))}
      </select>
    </label>
  );
}

/** A native <dialog>: the browser keeps focus inside, Escape and Android's
 *  back button close it, and focus returns to the button that opened it. */
function StationDialog({ stations, colorOf, onPick, onClosed }: StationPickerProps & { onClosed: () => void }) {
  const txt = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const close = () => ref.current?.close();
  return (
    <dialog
      ref={ref}
      aria-label={txt.pickStation}
      onClose={onClosed}
      // Everything inside has its own element, so a tap on the dialog itself
      // is a tap beside it, on the backdrop.
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      className="m-auto max-h-[80dvh] w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-gray-200 bg-white p-0 text-gray-900 shadow-xl backdrop:bg-black/50 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
    >
      <div className="flex max-h-[80dvh] flex-col">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 py-1 pl-4 pr-1 dark:border-gray-800">
          <h2 className="text-sm font-bold">{txt.pickStation}</h2>
          <button
            type="button"
            onClick={close}
            title={txt.closeStationList}
            aria-label={txt.closeStationList}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
          >
            <X size={22} />
          </button>
        </div>
        <ul className="min-h-0 overflow-y-auto overscroll-contain">
          {stations.map((s) => (
            <li key={s.name} className="border-b border-gray-100 last:border-0 dark:border-gray-900">
              <button
                type="button"
                onClick={() => {
                  // Closed first: that puts focus back on the opener, and
                  // the pick then moves it on to the station's card.
                  close();
                  onPick(s);
                }}
                className="flex min-h-12 w-full items-center gap-2 px-4 py-2 text-left text-base active:bg-gray-100 dark:active:bg-gray-900"
              >
                <span className="min-w-0 flex-1 break-words"><span {...NO_TRANSLATE}>{displayName(s.name)}</span></span>{" "}
                {/* Spaces: screen readers read a button as one sentence. */}
                <StepFreeMark station={s.name} />{" "}
                <span className="flex shrink-0 gap-0.5">
                  {s.lines.map((l) => (
                    <Fragment key={l}><LineBadge id={l} color={colorOf(l)} />{" "}</Fragment>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
