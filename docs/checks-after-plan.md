# Checks for after the plan

What to check once every step of [audit-2026-12.md](audit-2026-12.md) is done, and what to keep checking after that. Written on 31 December 2026. **Claude** can do a check in a session; **you** means it needs your login, your phone or your judgement.

## Once, when the plan is finished

### The live site

- [ ] **Everything opens:** the map, a station card, `/reisinfo`, the planner, `/privacy`, the English pages and a wrong address (the 404 page). No errors in the browser console. *Claude*
- [ ] **Security headers** are still there, on normal pages and on the 404 page. *Claude*
- [ ] **Accessibility scan** (axe) of the main pages: Dutch and English, light and dark, phone and desktop. *Claude*
- [ ] **Speed** compared with 31 December: first content after 0.3 seconds on this PC, about 0.8 MB from our own site on a first visit. deck.gl 10 (step 6) can change this. *Claude*
- [ ] **On a real iPhone and Android phone:** the list of step 5 once more, as deck.gl 10 is live by then. *you*
- [ ] **VoiceOver or TalkBack:** open the menu, pick a station, read its departures. *you*

### Step-free stations

- [ ] **The eight stations GVB changed at once** (Europaplein, Gaasperplas, Gein, Isolatorweg, Reigersbos, Spaklerweg, Station Bijlmer ArenA, Strandvliet) still say "Rolstoelvriendelijk" on GVB's site. *Claude*
- [ ] **Ask GVB or a wheelchair user** whether those eight really are step-free: we found no announcement. *you*
- [ ] **Every GVB link** on our station pages opens the right metro stop. Holendrecht's opened a bus stop until 31 December; all others were read that day. *Claude, at the monthly check*

### Messages

- [ ] **A disruption without a line** shows at its line. Look when GVB reports one ("Rituitval M5x"): the menu should show a warning at that line. *you, or Claude when you spot one*
- [ ] **No NS train messages** at Noord and Van der Madeweg, and no real GVB message missing: compare [our list](https://api.amsterdammetro.nl/api/alerts) with GVB's site on two or three different days in January. The filter rests on one day of messages. *Claude*
- [ ] **A GVB message and our own notice with the same news** do not show twice (step 4a), and a lift fault never hides a notice. *Claude*
- [ ] **The correction log** (step 4b) in Render: a line every 5 minutes, with no line of the metro standing out. *you*
- [ ] **A delayed train around midnight** keeps its delay on the map and the station card (step 4c). *Claude*
- [ ] **The New Year notices** are out of `notices.json`. *Claude*

### GitHub and Render

- [ ] **Dependabot's first run** with the 7-day wait (Saturday 2 January): the updates it offers are at least a week old. *Claude*
- [ ] **A small update merges itself** under the new protection of `main`, and waits for the tests. *Claude*
- [ ] **The pinned GitHub Actions** get an update from Dependabot when a new version comes out. *Claude*
- [ ] **Security alerts:** none open. *Claude*
- [ ] **Backend memory** in Render stays flat over a week. It was killed at 512 MB on 29 October. *you*
- [ ] **The plan itself:** every box is ticked, or has a line saying why not. *Claude*

## Regularly

| When | Check | Who |
|---|---|---|
| Every week | GVB's lift faults, with a line in the [check log](step-free-stations.md#check-log). After 10 days without a check, the site stops showing "lift out of service". | Claude; you answer the cookie banner |
| Every week | Dependabot: did the small updates merge, and is a big one waiting for you? | Claude |
| Every month | Every station's page on GVB's site ([how](step-free-stations.md#how-to-check-a-station)). Next: around **31 January**. | Claude + you |
| Every month | Search Console: indexed pages, clicks and searches. Next export: **3 January**. | you |
| Every month | Render: memory, errors in the log and the bill | you |
| Every month | Old notices out of [`notices.json`](../backend/app/notices.json) | Claude |
| Every three months | Map, station card and planner on a real phone | you |
| Every three months | Privacy policy: still true for what the site stores and which services it uses? | Claude + you |
| Twice a year | A full audit like the one of December. Next: **June 2027**. | Claude |

## Dates to remember

| Date | What |
|---|---|
| 11 January – 25 February 2027 | Escalator at Kraaiennest closed. The lift matters more then: check it weekly. |
| 8 – 18 February 2027 | Lift at Station Zuid closed (WTC side, to the tram and bus station). It is not the metro lift, so the station stays step-free. |
| 22 February – 4 March 2027 | Lift at Sloterdijk's bus station (Carrascoplein) closed. Not the metro lift either. |
| Before 4 April 2027 | Make the first and last metro file again: `python make_first_last.py gtfs-nl.zip` in `backend/`, with a fresh timetable (about 230 MB, ask before downloading). After that day the live page stops showing the times; the text for search engines keeps them, with their end date, until the next deploy. Do it earlier when GVB changes its timetable. *Claude* |
| March 2027 | GVB's next test of the new metro network: repeat the dry run in [metro-network-2028-plan.md](metro-network-2028-plan.md). |
| Before 30 March 2027 | Certificate of amsterdammetro.nl renews by itself. Look once that it did. |
| During 2027 | GVB replaces all lifts, line 50 first. Check the lift faults more often. |
| 12 December 2027 (expected) | The metro lines change to M1–M5. |
