import { Fragment } from "react";
import { ChevronDown, Moon } from "lucide-react";
import { Num } from "../components/Num";
import { Place } from "../components/Place";
import { type FirstLastRow, TIMETABLE, firstLastAt, firstLastPerLine, kindOfDay } from "../data/firstLast";
import { useLang } from "../i18n";
import { longDate } from "../longDate";
import { useTravelT } from "./strings";
import { clock } from "./time";
import type { StationInfo } from "./types";
import { LineBadge } from "./ui";

const DAYS = ["weekday", "saturday", "sunday"] as const;

interface TableRow extends FirstLastRow {
  from?: string;
  /** Today's hours, where they are not the usual ones; "none" when today's
   *  timetable does not have this direction (a line diverted by works). */
  today?: [first: string, last: string] | "none";
}

/** A row's own hours for today, when the timetable of today says otherwise:
 *  New Year's Eve, a holiday, works, or a table that needs renewing. */
function withToday(row: FirstLastRow, info: StationInfo): TableRow {
  const today = info.directions.find((d) => d.line === row.line && row.to.includes(d.headsign));
  if (!today) return info.directions.length > 0 ? { ...row, today: "none" } : row;
  if (!today.first_ts || !today.last_ts) return row;
  const [first, last] = [today.first_ts, today.last_ts].map((ts) => clock(ts).replace(/^0(?=\d:)/, ""));
  const usual = row[kindOfDay(info.service_day)];
  return first === usual[0] && last === usual[1] ? row : { ...row, today: [first, last] };
}

/** The first and last scheduled metro per direction of a station. The same
 *  times are in the page's built HTML (seo/routeHtml.ts). */
export function FirstLastMetro({ station, info, colorOf, nowMs }: {
  station: string;
  /** Today's service at a station; ignored while it is still another one's. */
  info: StationInfo | null;
  colorOf: (line: string) => string;
  nowMs: number;
}) {
  const rows = firstLastAt(station, nowMs);
  const today = info?.station === station ? info : null;
  return <FirstLastTable rows={today ? rows.map((r) => withToday(r, today)) : rows} colorOf={colorOf} />;
}

/** Every line both ways, from the terminus it starts at. */
export function FirstLastLines({ colorOf, nowMs }: { colorOf: (line: string) => string; nowMs: number }) {
  return <FirstLastTable rows={firstLastPerLine(nowMs)} colorOf={colorOf} todayElsewhere />;
}

/** Folded, as what is above it is about today; when today is different, the
 *  heading says so without opening it. */
function FirstLastTable({ rows, colorOf, todayElsewhere = false }: {
  rows: TableRow[];
  colorOf: (line: string) => string;
  /** Say where today's hours are: this table does not know them. */
  todayElsewhere?: boolean;
}) {
  const txt = useTravelT();
  const lang = useLang();
  if (rows.length === 0) return null;
  return (
    <details className="group mt-3 border-t border-[#ebe3d2] pt-2.5 dark:border-[#232b3e]">
      <summary className="flex min-h-8 cursor-pointer list-none flex-wrap items-center gap-1.5 text-xs font-semibold text-[#7b2132] dark:text-[#c8a951] [&::-webkit-details-marker]:hidden">
        <Moon size={13} aria-hidden />
        <h4 className="smallcaps">{txt.firstLast}</h4>{" "}
        {rows.some((r) => r.today) && (
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900 dark:bg-amber-950/60 dark:text-amber-100">{txt.todayDiffers}</span>
        )}
        <ChevronDown size={14} aria-hidden className="transition group-open:rotate-180 motion-reduce:transition-none" />
      </summary>
      <table className="mt-1.5 w-full text-left text-xs text-[#4a4436] dark:text-[#b9bfcc]">
        <thead>
          <tr className="align-bottom text-[11px] text-[#6b6455] dark:text-[#8b93a7]">
            <th scope="col" className="pb-1 font-semibold">{txt.direction}</th>
            {DAYS.map((d) => (
              <th key={d} scope="col" className="pb-1 pl-2 font-semibold">{txt.dayKinds[d]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={`${r.line}-${r.to}`}>
              <tr className="border-t border-[#efe8d8] align-top dark:border-[#1c2436]">
                <th scope="row" className="py-1.5 font-semibold">
                  <span className="flex flex-wrap items-start gap-x-1.5 gap-y-0.5">
                    <LineBadge id={r.line} color={colorOf(r.line)} small />
                    <span className="min-w-0 break-words">
                      {r.from && <><Place name={r.from} /> → </>}
                      <Place name={r.to} />
                    </span>
                  </span>
                </th>
                {DAYS.map((d) => (
                  <td key={d} className="py-1.5 pl-2 tabular-nums">
                    <span className="whitespace-nowrap"><Num>{r[d][0]}</Num> –</span>{" "}
                    <Num>{r[d][1]}</Num>
                  </td>
                ))}
              </tr>
              {r.today && (
                <tr className="bg-amber-50 font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
                  <th scope="row" className="py-1 pl-1.5">{txt.onlyToday}</th>
                  <td colSpan={3} className="py-1 pl-2 tabular-nums">
                    {r.today === "none" ? txt.seeBoard : <><Num>{r.today[0]}</Num> – <Num>{r.today[1]}</Num></>}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      <p className="mt-1.5 text-[11px] leading-snug text-[#6b6455] dark:text-[#8b93a7]">
        {todayElsewhere && <>{txt.todayAtStation} </>}
        {txt.firstLastNote(longDate(TIMETABLE.made, lang), longDate(TIMETABLE.validUntil, lang))}
      </p>
    </details>
  );
}
