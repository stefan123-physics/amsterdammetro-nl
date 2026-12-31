import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Station } from "../types";
import { displayName } from "../data/network";
import { stepFree } from "../data/accessibility";
import { useMedia } from "../hooks/useMedia";
import { useT } from "../i18n";
import { MENU_WIDTH } from "../menuWidth";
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
 *  back button close it, and focus returns to the button that opened it. It
 *  lies exactly over the side panel, as a page of the menu. */
function StationDialog({ stations, colorOf, onPick, onClosed }: StationPickerProps & { onClosed: () => void }) {
  const txt = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    // Not on the close button, where the browser puts it: Safari then draws
    // a focus ring around it, also after a tap.
    title.current?.focus();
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
      className={`fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none ${MENU_WIDTH} overflow-hidden border-0 border-r border-gray-200 bg-white p-0 text-gray-900 backdrop:bg-transparent dark:border-gray-800 dark:bg-gray-950 dark:text-gray-100`}
    >
      <div className="flex h-full flex-col pt-[env(safe-area-inset-top)]">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-gray-200 py-2 pl-[max(1rem,env(safe-area-inset-left))] pr-2 dark:border-gray-800">
          <h2 ref={title} tabIndex={-1} className="text-base font-bold outline-none">{txt.pickStation}</h2>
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
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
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
                className="flex min-h-12 w-full items-center gap-1.5 py-2 pl-[max(1rem,env(safe-area-inset-left))] pr-3 text-left text-sm active:bg-gray-100 dark:active:bg-gray-900"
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
