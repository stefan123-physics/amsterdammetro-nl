# Plan: a calm opening, without flashes or the flat map first

**Status: for later, not started** (written 30 Dec 2026). Research only: no app code has changed. Related: [adaptive-3d.md](adaptive-3d.md), [browser-translation.md](browser-translation.md).

## The problem

Opening amsterdammetro.nl shows, in this order:

1. a white screen;
2. a flicker: beige, then white again;
3. the flat 2D map, seen from far above;
4. the zoom in, with the 3D buildings arriving on the way.

There are two separate wishes: no flashes (1 and 2), and no flat map first (3).

## Why it flashes

| What you see | Cause | How long |
|---|---|---|
| White screen | `index.html` arrives with an empty `#root` and no background colour, so the page is white until the JavaScript runs | 0.03–0.4 s on desktop, 0.2–1.2 s on a slowed phone |
| Beige, then white again | The `Suspense` placeholder in `App.tsx` is beige (`swatch[0]`). When the map code has loaded it goes away, but the map's canvas is still transparent, so the app's own `bg-white` shows through until the first map frame | 0.3 s to several seconds |
| Metro lines stretched, then a jump | deck.gl draws the lines on its own canvas, which starts at the browser's default 300×150 pixels, stretched over the whole map, until it gets its real size | a fraction of a second to about 2 s |

All of this happens before the opening zoom starts; the zoom is not the cause.

### How this was measured

The live site, recorded frame by frame on 30 Dec 2026 in headless Chrome with an Intel UHD 620 graphics chip: 1280×800, and 390×844 at 2x with the processor slowed 4 times. First visits and reloads. Every recording in the default style (Liberty) showed white → beige → white before the map (the slowest phone run ended before the map came).

Then one thing at a time was changed, with extra CSS in the test browser only:

| Change | First white | Second white | Stretched lines |
|---|---|---|---|
| None | yes | yes | yes |
| Beige on `html` | **gone** | yes | not checked |
| Beige on `main` (behind the map) | yes | **gone** | not checked |
| Both, and the lines canvas hidden until it has its size | **gone** | **gone** | **gone** |

The last row held in two desktop loads and one phone load.

## Why the flat map comes first

By design, in `frontend/src/components/MetroMap.tsx`:

- `INTRO_START` looks straight down (pitch 0) from zoom 10.8. The `3d-buildings` layer has `minzoom: 13.5`, so **no buildings can show at the start, however long we wait**.
- The buildings are added only after the first view is on screen (`onIdleOrAfter`, at most 2.5 s): #187 did this so the map and its trains appear first, #190 added the time limit.
- The opening zoom to `INTRO_END` (zoom 15, pitch 58) waits for the same moment. #166 did this because on an iPhone 11 Pro the flight started while the map was still being built, and showed little more than its start and end.

So buildings and zoom start together, in the heaviest second on a slow device.

A cover (the "veil") already exists in `MetroMap.tsx`, but only for switching the map style. Nothing covers the startup.

## Options

### A. Only remove the flashes

1. `index.html`: give the page the beige map colour (`#f8f4f0`) in an inline style. The CSP allows inline styles, not inline scripts.
2. `App.tsx`: put the chosen style's `swatch[0]` behind the map, instead of the white that shows through.
3. `MetroMap.tsx`: keep the lines hidden until their canvas has its real size.

**Downsides**

- It doesn't load faster: a calm beige screen replaces the flashes.
- The lines appear slightly later, because the stretched version is no longer shown.
- With a dark map style saved, there is still a short light flash: the choice is only known once JavaScript runs. The 404 page solves this with a small hashed script in the head, at the cost of one more render-blocking file.
- Pages that share `index.html`, such as `/reisinfo`, may briefly show beige before their own background. Check them.
- The map still starts flat.

### B. A covered 3D opening (recommended)

Everything in A, and:

1. Start closer and tilted (zoom above 13.5), so buildings are in view from the start, and fly a shorter way in.
2. Add the buildings at once instead of after the first view.
3. Keep the cover up at startup, in the map's own colour rather than white, and lift it when the first view with buildings is ready. Always with a time limit, so nobody gets stuck behind it.

**Downsides**

- Visitors look at a plain screen longer, most of all on slow phones and connections.
- The wide opening view of the whole metro network is lost.
- It undoes the choice of #187 to show the map and trains first; a visitor who only wants to see the trains waits longer.
- More work before the first view. The frame-rate watch may step down to Light sooner, which has no buildings at all.
- If the time limit is reached first, buildings still pop in after the cover lifts.
- Lighthouse and PageSpeed scores may drop, because the map shows later.

A cover alone, without the closer start, doesn't help: it would lift to the same flat map.

## Not known yet

- Nothing was tested on a real iPhone or in Safari. The causes should be the same, the timings will differ.
- Option B is a proposal: it has not been built or measured.
- The dark style was recorded once (white → black → dark blue); no fix was tried on it.

## When picking this up

- [ ] Choose A or B.
- [ ] Record the opening before and after: desktop and phone size, first visit and reload, light and dark style.
- [ ] Check a real iPhone, a slow connection, Light mode, and "reduce motion" (which skips the flight).
- [ ] Check `/reisinfo`, `/privacy` and the `/en` pages for a new flash.
- [ ] Check that following a train and switching map style still work; the cover is shared with the style switch.
- [ ] Update [adaptive-3d.md](adaptive-3d.md) if the opening changes.
