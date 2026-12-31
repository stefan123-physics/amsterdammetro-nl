import { type CSSProperties, Fragment, type KeyboardEvent, useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import type { Station } from "../types";
import { displayName } from "../data/network";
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

/** The way to a station without pointing at the map: a list with the step-free
 *  marks and line colours. Not a native select, which can only hold text, and
 *  which Android draws over the whole screen without a way out other than
 *  picking a station. On a touch screen the list covers the menu; with a mouse
 *  it drops down from the field. */
export function StationPicker({ stations, colorOf, onPick }: StationPickerProps) {
  const txt = useT();
  const touch = useMedia("(pointer: coarse)");
  const field = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const sorted = [...stations].sort((a, b) => displayName(a.name).localeCompare(displayName(b.name), "nl"));

  return (
    <div className="mb-4">
      <span aria-hidden className="mb-1 block text-xs font-semibold text-gray-600 dark:text-gray-300">{txt.pickStation}</span>
      <button
        ref={field}
        id="station-picker"
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        onKeyDown={(e) => {
          // As a select opens.
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          setOpen(true);
        }}
        className={`flex items-center justify-between gap-2 text-left ${FIELD} ${touch ? "" : "sm:min-h-9"}`}
      >
        <span>{txt.pickStationPrompt}</span>
        <ChevronDown size={16} className="shrink-0 text-gray-500 dark:text-gray-400" aria-hidden />
      </button>
      {open && (
        <StationDialog
          stations={sorted}
          colorOf={colorOf}
          onPick={onPick}
          onClosed={() => setOpen(false)}
          below={touch ? null : field.current}
        />
      )}
    </div>
  );
}

/** Under the field, wider where the menu is too narrow for a name with four
 *  lines, and always tall enough to use: in a low window it moves up. */
function dropDown(field: HTMLElement): CSSProperties {
  const r = field.getBoundingClientRect();
  const top = Math.max(8, Math.min(r.bottom + 4, window.innerHeight - 288));
  return {
    top,
    left: r.left,
    width: Math.min(Math.max(r.width, 320), window.innerWidth - r.left - 8),
    maxHeight: Math.min(448, window.innerHeight - top - 8),
  };
}

/** Arrow keys, Home, End, and typing the start of a name, as in a select. */
function useListKeys() {
  const typed = useRef({ text: "", at: 0 });
  return (e: KeyboardEvent<HTMLElement>) => {
    // Escape closes the list (the browser does that), not also what the app
    // would close on the map behind it.
    if (e.key === "Escape") return e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>("li button")];
    const now = rows.indexOf(document.activeElement as HTMLElement);
    let to: number;
    if (e.key === "ArrowDown") to = Math.min(now + 1, rows.length - 1);
    else if (e.key === "ArrowUp") to = Math.max(now - 1, 0);
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = rows.length - 1;
    // A space picks the station, unless it is part of a name being typed.
    else if (e.key.length === 1 && (e.key !== " " || (typed.current.text && e.timeStamp - typed.current.at < 800))) {
      const again = e.timeStamp - typed.current.at < 800 ? typed.current.text : "";
      const text = again + e.key.toLowerCase();
      typed.current = { text, at: e.timeStamp };
      const starts = (row: HTMLElement) => row.textContent!.trim().toLowerCase().startsWith(text);
      // One letter goes on to the next name with it; more letters stay on a
      // name that still fits.
      const from = text.length === 1 ? now + 1 : Math.max(now, 0);
      const found = [...rows.slice(from), ...rows.slice(0, from)].find(starts);
      to = found ? rows.indexOf(found) : now;
    } else return;
    e.preventDefault();
    e.stopPropagation(); // not a shortcut of the app
    rows[to]?.focus();
  };
}

/** A native <dialog>: the browser keeps focus inside, Escape and Android's
 *  back button close it, and focus returns to the button that opened it.
 *  `below` a field it drops down from it; without one it lies exactly over the
 *  side panel, as a page of the menu. */
function StationDialog({ stations, colorOf, onPick, onClosed, below }: StationPickerProps & { onClosed: () => void; below: HTMLElement | null }) {
  const txt = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const onKeyDown = useListKeys();
  const [place] = useState(() => (below ? dropDown(below) : undefined));
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    // The first station, or the title: not the close button, where the
    // browser puts it. Safari then draws a focus ring around it, also after
    // a tap.
    if (below) ref.current?.querySelector<HTMLElement>("li button")?.focus();
    else title.current?.focus();
    if (!below) return;
    // The field moves with the window; as a select does, the list closes.
    const onResize = () => ref.current?.close();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [below]);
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
      onKeyDown={onKeyDown}
      style={place}
      className={`fixed m-0 overflow-hidden bg-white p-0 text-gray-900 backdrop:bg-transparent dark:bg-gray-950 dark:text-gray-100 ${
        below
          ? "flex-col rounded-lg border border-gray-300 shadow-xl open:flex dark:border-gray-700"
          : `inset-y-0 left-0 right-auto h-dvh max-h-none ${MENU_WIDTH} border-0 border-r border-gray-200 dark:border-gray-800`
      }`}
    >
      <div className={below ? "flex min-h-0 flex-1 flex-col" : "flex h-full flex-col pt-[env(safe-area-inset-top)]"}>
        {!below && (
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
        )}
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
                className={`flex w-full items-center gap-1.5 text-left text-sm active:bg-gray-100 dark:active:bg-gray-900 ${
                  below
                    ? "min-h-9 px-2.5 py-1.5 -outline-offset-2! hover:bg-gray-100 focus:bg-gray-100 dark:hover:bg-gray-900 dark:focus:bg-gray-900"
                    : "min-h-12 py-2 pl-[max(1rem,env(safe-area-inset-left))] pr-3"
                }`}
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
