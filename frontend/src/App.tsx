import { type CSSProperties, lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { PanelLeftOpen } from "lucide-react";
import "./tabMemory"; // first: puts back what a closed browser lost
import { useAlerts } from "./hooks/useAlerts";
import { AlertAnnouncer } from "./components/AlertList";
import { strings, useLang, useT } from "./i18n";
import { pagePath } from "./i18n/paths";
import { setPageMeta } from "./seo/site";
import { stationSlug } from "./data/network";
import { type Quality, startQuality, useQualityPref } from "./quality";
import { carried, carryOver } from "./i18n/translated";
import { Sidebar } from "./components/Sidebar";
import { LiveBadge } from "./components/LiveBadge";
import { EnglishHint } from "./components/EnglishHint";
import { DepartureBoard } from "./components/DepartureBoard";
import { FollowAnnouncer } from "./components/FollowAnnouncer";
import { BOARD, focusFirst, MAP, MENU_BUTTON, TRAIN_CARD } from "./focus";
import { fetchLines, fetchShapes, fetchStations } from "./api";
import { glideFrom } from "./animate";
import { AnimatedTrain, Line, ShapeGeom, Station, Status } from "./types";
import { MAP_STYLES, useMapStyle, useThemeToggle } from "./theme";
import { streamWhileVisible } from "./stream";
import { usePrivacyRoute } from "./hooks/usePrivacyRoute";
import { useTravelRoute } from "./hooks/useTravelRoute";
import { useMedia } from "./hooks/useMedia";
import { MENU_WIDTH } from "./menuWidth";
import { useSidebarOpen } from "./hooks/useSidebarOpen";
import { ChunkErrorBoundary } from "./components/ChunkErrorBoundary";
import { MapErrorBoundary } from "./components/MapErrorBoundary";

// Rarely opened; kept out of the initial bundle.
const PrivacyPolicy = lazy(() =>
  import("./components/PrivacyPolicy").then((m) => ({ default: m.PrivacyPolicy })),
);
// The travel-info page is a separate chunk: map visitors never download it.
const TravelInfoPage = lazy(() => import("./travel/TravelInfoPage"));
// The map (MapLibre and deck.gl, most of the JavaScript) is its own chunk:
// the menu, its text and the map's background show while it loads.
const loadMap = () => import("./components/MetroMap");
const MetroMap = lazy(() => loadMap().then((m) => ({ default: m.MetroMap })));
// Start the download right away, before React renders.
void loadMap();

// Require a few consecutive empty snapshots before actually clearing the
// map: metro service does legitimately stop overnight, but a single empty
// one is more likely a transient backend hiccup (e.g. mid-refresh) than
// every train vanishing at once.
const EMPTY_SNAPSHOTS_BEFORE_CLEAR = 3;
/** The menu's width on wide screens: the 18rem in MENU_WIDTH. */
const MENU_WIDTH_PX = 288;
const STATIC_RETRY_MIN_MS = 2000;
const STATIC_RETRY_MAX_MS = 30000;

export default function App() {
  const [mapStyle, setMapStyle] = useMapStyle();
  const { palette, styleUrl, swatch } = MAP_STYLES[mapStyle];
  const toggleTheme = useThemeToggle(mapStyle, setMapStyle);
  const [lines, setLines] = useState<Line[]>([]);
  const [stations, setStations] = useState<Station[]>([]);
  const [shapes, setShapes] = useState<Record<string, ShapeGeom>>({});
  const [trains, setTrains] = useState<AnimatedTrain[]>([]);
  const [status, setStatus] = useState<Status | null>(null);
  const [visibleLines, setVisibleLines] = useState<string[]>([]);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [hoveredStation, setHoveredStation] = useState<Station | null>(null);
  const [selectedStation, setSelectedStation] = useState<Station | null>(null);
  const [followedTrainId, setFollowedTrainId] = useState<string | null>(null);
  // Bumped to rebuild the map from scratch: after a lost WebGL context, or
  // from the crash fallback. A new key remounts MapLibre and deck.gl with
  // fresh contexts; the camera stays where it was (see lastView).
  const [mapKey, setMapKey] = useState(0);
  const [mapLost, setMapLost] = useState(false);
  const onMapContextLost = useCallback(() => setMapLost(true), []);
  useEffect(() => {
    if (!mapLost) return;
    // A backgrounded phone gets no new context until the page is shown
    // again, so rebuild only once it is visible.
    let timer: number | undefined;
    const rebuild = () => {
      if (document.visibilityState !== "visible") return;
      timer = window.setTimeout(() => {
        setMapKey((k) => k + 1);
        setMapLost(false);
      }, 300);
    };
    rebuild();
    document.addEventListener("visibilitychange", rebuild);
    return () => {
      document.removeEventListener("visibilitychange", rebuild);
      window.clearTimeout(timer);
    };
  }, [mapLost]);
  const [error, setError] = useState<string | null>(null);
  const { showPrivacy, openPrivacy, closePrivacy } = usePrivacyRoute();
  const { showTravel, openTravel, closeTravel } = useTravelRoute();
  // Bumped to ask the map to fly to a station (from "Op kaart").
  const [focusStation, setFocusStation] = useState<{ station: Station; nonce: number } | null>(null);
  // The camera follows the visitor's latest explicit choice: following a train
  // and flying to a station are exclusive, or the follow-cam (which re-centres
  // on its train every 0.7 s) pulls the map straight back from the station.
  const flyToStation = (station: Station) => {
    setFollowedTrainId(null);
    setFocusStation({ station, nonce: Date.now() });
  };
  // Keyboard and screen readers: when the thing with focus goes away (a card
  // closes, the menu slides off), the browser drops focus to the top of the
  // page. Handlers name where it goes next; the effect moves it there once
  // that is on screen.
  const focusNext = useRef<string | null>(null);
  // Open again after a language switch reloaded a translated page.
  const [sidebarOpen, openSidebar, closeSidebar] = useSidebarOpen(carried<boolean>("sidebarOpen") ?? false);
  useEffect(() => carryOver("sidebarOpen", () => sidebarOpen), [sidebarOpen]);
  // The menu slides over the map on every screen. The map never changes size
  // for it: resizing a live WebGL map during the slide made it jump in steps.
  // On a wide screen the map stays in use beside the menu, so what shares its
  // left side keeps clear of it.
  const phone = useMedia("(max-width: 47.99rem)");
  const menuInset = sidebarOpen && !phone ? MENU_WIDTH_PX : 0;
  useEffect(() => {
    const want = focusNext.current;
    focusNext.current = null;
    if (want) focusFirst(want, MAP);
  }, [sidebarOpen, selectedStation, followedTrainId]);
  const closeBoard = () => {
    focusNext.current = sidebarOpen ? "#station-picker" : MAP;
    setSelectedStation(null);
  };
  // A click on empty map closes what is on top, one thing at a time: the
  // station card, the followed train's card, then the menu. On a phone the
  // menu is a drawer over those cards, so there it goes first; on a wider
  // screen the cards are beside it, and closing it first would leave the card
  // the visitor meant to close.
  const closeTopmost = () => {
    if (sidebarOpen && phone) closeSidebar();
    else if (selectedStation) {
      focusNext.current = MAP;
      setSelectedStation(null);
    } else if (followedTrainId) setFollowedTrainId(null);
    else closeSidebar();
  };
  const alerts = useAlerts();
  const txt = useT();
  const lang = useLang();
  // How much 3D to draw (src/quality.ts). "auto" starts full on every device;
  // the map steps down to lite if it can't keep up.
  const qualityPref = useQualityPref();
  const [autoStart] = useState(() => startQuality("auto"));
  const [slowDevice, setSlowDevice] = useState(false);
  const quality: Quality = qualityPref === "auto" ? (slowDevice ? "lite" : autoStart) : qualityPref;
  const page = showTravel ? "/reisinfo" : showPrivacy ? "/privacy" : "/";
  // The travel page sets its own head tags: they name its station.
  useEffect(() => {
    if (page !== "/reisinfo") setPageMeta(page, lang);
  }, [page, lang]);
  // Phones: the sidebar is a drawer over the map. Left open from before the
  // travel page, it would be all one sees on the way back, so close it on
  // every return (page buttons and the browser's back button alike).
  const wasTravel = useRef(showTravel);
  useEffect(() => {
    if (wasTravel.current && !showTravel && window.matchMedia("(max-width: 47.99rem)").matches) {
      focusNext.current = MENU_BUTTON;
      closeSidebar();
    }
    wasTravel.current = showTravel;
  }, [showTravel, closeSidebar]);
  // Back on the map from a full-screen page: focus returns to what opened it.
  const opener = useRef<Element | null>(null);
  const wasPage = useRef(page);
  useEffect(() => {
    const back = wasPage.current !== "/" && page === "/";
    wasPage.current = page;
    if (!back) return;
    if (opener.current instanceof HTMLElement) opener.current.focus({ preventScroll: true });
    if (!opener.current || document.activeElement !== opener.current) focusFirst(MENU_BUTTON);
    opener.current = null;
  }, [page]);
  // Open /reisinfo on the station selected on the map, if any; otherwise the
  // page falls back to a favourite, a recent station or CS.
  const openTravelForSelection = () => {
    opener.current = document.activeElement;
    openTravel(selectedStation ? stationSlug(selectedStation.name) : undefined);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The travel page handles its own Escape (help panel, back to the map);
      // it must not also drop the map's selection and followed train.
      if (showTravel) return;
      if (e.key === "Escape") {
        if (showPrivacy) {
          closePrivacy();
          return;
        }
        if (document.activeElement?.closest(`${BOARD}, ${TRAIN_CARD}`)) focusNext.current = MAP;
        setFollowedTrainId(null);
        setSelectedStation(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showPrivacy, closePrivacy, showTravel]);

  // Tracks, stations and shapes: everything else is drawn on top of them, so
  // keep retrying (backoff) until they arrive — the backend may still be
  // loading GTFS after a deploy, or briefly unreachable.
  useEffect(() => {
    let stop = false;
    let timer: number | undefined;
    let delay = STATIC_RETRY_MIN_MS;
    const load = async () => {
      try {
        const [l, s, sh] = await Promise.all([
          fetchLines(),
          fetchStations(),
          fetchShapes(),
        ]);
        if (stop) return;
        setLines(l);
        setStations(s);
        setShapes(sh);
        setVisibleLines(l.map((x) => x.id));
        setError(null);
      } catch {
        if (stop) return;
        setError(strings().backendError);
        timer = window.setTimeout(load, delay);
        delay = Math.min(delay * 2, STATIC_RETRY_MAX_MS);
      }
    };
    load();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, []);

  // Trains and status arrive together on one server-sent event stream
  // (pushed every 5s). On a dropped connection the last state stays drawn.
  useEffect(() => {
    let emptyStreak = 0;
    return streamWhileVisible(({ trains: t, status: s, asOf }) => {
      if (t.length === 0) {
        emptyStreak += 1;
        if (emptyStreak >= EMPTY_SNAPSHOTS_BEFORE_CLEAR) setTrains([]);
      } else {
        emptyStreak = 0;
        const fresh = t.map((x) => ({ ...x, fetchedAt: asOf }));
        const now = Date.now();
        setTrains((shown) => glideFrom(shown, fresh, now));
      }
      setStatus(s);
      setLastUpdated(new Date());
    });
  }, []);

  useEffect(() => {
    if (!sidebarOpen) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => {
      document.body.style.overflow = mq.matches ? "hidden" : "";
    };
    sync();
    mq.addEventListener("change", sync);
    return () => {
      document.body.style.overflow = "";
      mq.removeEventListener("change", sync);
    };
  }, [sidebarOpen]);

  const toggleLine = (id: string) =>
    setVisibleLines((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  return (
    <div
      className="flex h-dvh min-h-0 overflow-hidden bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100"
      style={{ "--menu-inset": `${menuInset}px` } as CSSProperties}
    >
      {/* First Tab stop: the text version of what the map shows. Hidden until
          focused, so the map looks the same for everyone else. */}
      <nav aria-label={txt.textVersion} className="contents">
      <a
        href={pagePath("/reisinfo", lang)}
        inert={showTravel || showPrivacy}
        onClick={(e) => {
          e.preventDefault();
          openTravelForSelection();
        }}
        // not-sr-only resets padding to 0, so the focused padding is set after it.
        className="sr-only z-[70] rounded-lg bg-[#1f3a68] text-sm font-semibold text-white shadow-lg focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:px-4 focus:py-2.5"
      >
        {txt.textVersion}
      </a>
      </nav>
      <div
        aria-hidden={!sidebarOpen}
        className={`pointer-events-none fixed inset-0 z-40 bg-black/45 transition-opacity duration-300 ease-out motion-reduce:transition-none md:hidden ${
          sidebarOpen ? "opacity-100" : "opacity-0"
        }`}
      />
      {/* Behind a full-screen page the map and sidebar stay mounted (the page
          uses their live trains) but must not be reachable by Tab or a screen reader.
          Neither may a closed sidebar: it is off-screen, and focus would vanish into it. */}
      <div
        inert={showTravel || showPrivacy || !sidebarOpen}
        className={`fixed inset-y-0 left-0 z-50 ${MENU_WIDTH} overflow-hidden transition-transform duration-300 ease-out will-change-transform motion-reduce:transition-none ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <Sidebar
          lines={lines}
          visibleLines={visibleLines}
          onToggleLine={toggleLine}
          trains={trains}
          status={status}
          hoveredStation={hoveredStation}
          lastUpdated={lastUpdated}
          mapStyle={mapStyle}
          onMapStyleChange={setMapStyle}
          quality={quality}
          onOpenPrivacy={() => {
            opener.current = document.activeElement;
            openPrivacy();
          }}
          onOpenTravel={openTravelForSelection}
          onClose={() => {
            focusNext.current = MENU_BUTTON;
            closeSidebar();
          }}
          alerts={alerts}
          stations={stations}
          onPickStation={(s) => {
            setSelectedStation(s);
            flyToStation(s);
            // Phones: the drawer covers the map and the departure card.
            if (window.matchMedia("(max-width: 47.99rem)").matches) {
              focusNext.current = `${BOARD} h2`;
              closeSidebar();
            }
          }}
        />
      </div>
      <main inert={showTravel || showPrivacy} className="relative min-h-0 min-w-0 flex-1">
        <button
          id="menu-button"
          type="button"
          onClick={() => {
            focusNext.current = "#menu-hide";
            openSidebar();
          }}
          title={txt.menu}
          aria-label={txt.menu}
          aria-hidden={sidebarOpen}
          tabIndex={sidebarOpen ? -1 : 0}
          className={`absolute left-[max(0.75rem,env(safe-area-inset-left))] top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-[#4363D8] px-3.5 py-2 text-sm font-semibold text-white shadow-md transition-[opacity,transform,background-color,box-shadow] duration-300 ease-in-out hover:bg-[#3651b8] hover:shadow-lg dark:border-gray-700 dark:bg-[#4363D8]/40 dark:text-blue-100 dark:hover:bg-[#4363D8]/55 ${
            sidebarOpen
              ? "pointer-events-none translate-x-2 opacity-0"
              : "translate-x-0 opacity-100"
          }`}
        >
          <PanelLeftOpen size={18} strokeWidth={2.25} />
          <span className="hidden sm:inline">{txt.menu}</span>
        </button>
        {error && (
          <div className="absolute inset-x-0 top-0 z-10 bg-red-900/90 py-2 pl-[calc(1rem+var(--menu-inset))] pr-4 pt-[max(0.5rem,env(safe-area-inset-top))] text-sm">
            {error}
          </div>
        )}
        <MapErrorBoundary key={mapKey} onReset={() => setMapKey((k) => k + 1)}>
        <Suspense fallback={<div className="h-full w-full" style={{ backgroundColor: swatch[0] }} />}>
        <MetroMap
          quality={quality}
          lowRes={qualityPref === "auto" && slowDevice}
          watchFrames={qualityPref === "auto" && !slowDevice}
          onSlow={() => setSlowDevice(true)}
          onOpenTravel={openTravelForSelection}
          onContextLost={onMapContextLost}
          lines={lines}
          stations={stations}
          trains={trains}
          shapes={shapes}
          visibleLines={visibleLines}
          theme={palette}
          styleUrl={styleUrl}
          backdropColor={swatch[0]}
          followedTrainId={followedTrainId}
          onStationHover={setHoveredStation}
          onTrainClick={(t) => setFollowedTrainId(t.id)}
          onStationClick={(s) => {
            // Picking a station is a new choice: stop following, or the
            // follow-cam carries the map away from the station just opened.
            if (selectedStation?.name !== s.name) setFollowedTrainId(null);
            setSelectedStation((cur) => (cur?.name === s.name ? null : s));
          }}
          onStopFollow={() => setFollowedTrainId(null)}
          focusStation={focusStation}
          onMapBackgroundClick={sidebarOpen || selectedStation || followedTrainId ? closeTopmost : undefined}
          paused={showTravel}
          leftInset={menuInset}
        />
        </Suspense>
        </MapErrorBoundary>
        {mapLost && (
          <div role="status" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center pl-[var(--menu-inset)]">
            <span className="rounded-full bg-white/90 px-4 py-2 text-sm font-semibold text-gray-800 shadow dark:bg-gray-950/85 dark:text-gray-100">
              {txt.mapRecovering}
            </span>
          </div>
        )}
        <LiveBadge status={status} />
        <EnglishHint sidebarOpen={sidebarOpen} />
        <AlertAnnouncer alerts={alerts} />
        {selectedStation && (
          <DepartureBoard
            station={selectedStation}
            lines={lines}
            alerts={alerts}
            followable={new Set(trains.filter((t) => visibleLines.includes(t.line)).map((t) => t.id))}
            live={status?.is_live !== false}
            onFollow={(id) => {
              focusNext.current = `${TRAIN_CARD} button`;
              setFollowedTrainId(id);
              setSelectedStation(null);
            }}
            onClose={closeBoard}
            onMore={openTravelForSelection}
          />
        )}
        <FollowAnnouncer train={trains.find((t) => t.id === followedTrainId)} />
      </main>
      {showTravel && (
        <ChunkErrorBoundary onClose={closeTravel}>
          <Suspense
            fallback={
              // Same backdrop as the page, so the map never flashes through
              // while the page's chunk loads.
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#f3eee3] text-sm text-[#5b5446] dark:bg-[#0a0e18] dark:text-[#a9b0c2]">
                <span className="font-academic animate-pulse text-lg">{txt.travelInfoLoading}</span>
              </div>
            }
          >
            <TravelInfoPage
              stations={stations}
              lines={lines}
              trains={trains}
              status={status}
              theme={palette}
              onToggleTheme={toggleTheme}
              alerts={alerts}
              onClose={(station) => {
                closeTravel();
                // Only looked around: the map stays as it was, following
                // and an open card included.
                if (!station || station.name === selectedStation?.name) return;
                // Land on the station the visitor chose on the page. An open
                // card comes along, or it would still show the station from
                // before; with none open, none opens ("Op kaart" does that).
                if (selectedStation) setSelectedStation(station);
                flyToStation(station);
              }}
              onShowOnMap={(station) => {
                closeTravel();
                setSelectedStation(station);
                flyToStation(station);
              }}
            />
          </Suspense>
        </ChunkErrorBoundary>
      )}
      {showPrivacy && (
        <Suspense fallback={null}>
          <PrivacyPolicy onClose={closePrivacy} />
        </Suspense>
      )}
    </div>
  );
}
