# LoL Fearless Draft Organizer

A coaching tool for planning a League of Legends **Fearless Draft** series
(Best of 3 / Best of 5). In Fearless Draft, a champion picked in an earlier
game is locked for the rest of the series — this app tracks those locks for
you so a draft plan never accidentally reuses a champion.

Built for the **Cloud9 x JetBrains Hackathon** (Category 2: LoL Macro
Scouting & Draft Management). Pure static web app: no backend, no account,
no build step. Works from a local file, any static host, or GitHub Pages,
and keeps working offline after the first load (champion icons hotlink the
official Data Dragon CDN and fall back to initials if they cannot load).

## Features

- **Series setup** — name both teams, choose Bo3 or Bo5, live series score.
- **Standard competitive draft order** — Ban 3-3, Pick 1-2-2-1, Ban 2-2,
  Pick 1-2-1 (20 actions), with the current action highlighted.
- **Fearless locks enforced** — champions picked in earlier games are shown
  locked in the pool and on a banner, and cannot be picked *or* banned
  again. Bans from earlier games do not carry over, matching the format.
- **Champion pool** — all 173 champions with search and lane filters
  (Top / Jungle / Mid / ADC / Support). Duplicates inside one game are
  blocked, with a plain-language explanation for every rejected tap.
- **Role assignment** — picks auto-assign to the champion's first free lane;
  change any pick's role with the dropdown (roles swap between teammates).
- **Coach notes per game** and a per-game winner marker.
- **Export** — copy the full series summary as text or download it as a
  `.txt` file (bans, role-ordered picks, Fearless locks per game, notes).
- **Auto-save** — the whole series persists in `localStorage`; refresh or
  close the tab and pick up where you left off. One-tap series reset.
- **Mobile-first dark UI** — designed to be usable courtside on a phone.

## Run it

Open `index.html` in any modern browser, or serve the folder:

```bash
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Project layout

```
index.html            Page structure
css/style.css         Dark esports theme, responsive layout
js/draft-logic.js     Pure draft rules (order, Fearless locks, export)
js/app.js             UI rendering, interactions, localStorage
data/champions.js     Champion snapshot generated from Riot Data Dragon
tests/                Node tests for the draft logic
```

## Tests

```bash
node tests/draft-logic.test.mjs
```

Covers the draft order, duplicate prevention, Fearless locking (pick and
ban), ban non-carryover, role auto-assignment/swapping, scoring and the
text export.

## Data source

Champion names, titles, class tags and icons come from
[Riot Data Dragon](https://ddragon.leagueoflegends.com) v16.24.1
(`champion.json`, en_US), snapshotted into `data/champions.js` so the demo
is stable. Data Dragon does not publish lane roles, so the
Top/Jungle/Mid/ADC/Support assignments are curated by hand from pro-play
conventions. Icons and splash art hotlink the official Data Dragon CDN.

This is an unofficial fan-made coaching tool. It is not affiliated with or
endorsed by Riot Games. League of Legends and all champion names are
trademarks of Riot Games, Inc.

## License

MIT — see [LICENSE](LICENSE).
