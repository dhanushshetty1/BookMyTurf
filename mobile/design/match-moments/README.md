# TurfArena · Match moments

Splash cards for the live cricket scoring screen. Open `index.html` to see every card
animating, or open any one file. Each file is self-contained HTML + CSS (fonts from
Google Fonts: Anton, Barlow Condensed). Names and scores are placeholder data.

These are design references: the app builds them natively in
`src/features/match-scoring/components/moments/` and does not bundle this folder.

## Files

| File | Shown when | App `MomentKind` |
|---|---|---|
| `balls/six.html` | six off the bat (also off a no-ball) | `six` |
| `balls/four.html` | four off the bat | `four` |
| `balls/wicket.html` | any wicket except bowled | `wicket` |
| `balls/bowled.html` | bowled | `bowled` |
| `balls/hat-trick.html` | a bowler's third wicket in a row | `hatTrick` |
| `milestones/fifty.html` | a batter reaches 50 | `fifty` |
| `milestones/century.html` | a batter reaches 100 | `century` |
| `milestones/big-score.html` | 150, 200, 250… | `bigScore` |
| `milestones/partnership.html` | a stand reaches 50, 100… | `partnership` |
| `flows/free-hit.html` | no-ball card → pinned FREE HIT strip → result with the FREE HIT tag | `noBall` + `PinnedNoticeBar` |
| `flows/hat-trick.html` | pinned ON A HAT-TRICK strip → hat-trick card | `PinnedNoticeBar` + `hatTrick` |
| `banners/slim-banners.html` | 52 px versions; the app uses this style for the pinned strips | `PinnedNoticeBar` |
| `preview/scorer-screen.html` | a six over the score card on the scorer screen | — |

## Rules

- Palette: Night `#06140E` · Deep turf `#12372A` · Turf `#1B8A4B` · Lime `#C6FF3D` ·
  Coral `#FF6B5A` · Blaze `#FF5A1F` · Chalk `#F4F7F2` (all Floodlight theme colours).
- Card: 358 × 200, radius 20 in the designs; in the app it covers the score card exactly
  (its radius, scaled down when the card is smaller). Slim banner: 358 × 52, radius 12.
- Motion: the files loop every 2.4 s for preview; in the app a card plays once and has
  faded out by 66% of that (~1.6 s). Stripes wipe in along −12°, the headline slams
  1.15 → 1 in ~120 ms, wickets shake. With *Reduce motion* on, a plain fade only.
- One card per ball: hat-trick > bowled > wicket > batter milestone > six > four >
  partnership > no-ball. A milestone reached on the same ball is the bottom strip.

## Free-hit and hat-trick redesign (in the app, newer than the HTML files)

Lime always means free hit and blaze always means hat-trick. Forward chevrons mean
"next ball" and wicket dots count the wickets.

- **Free hit, 3 steps.**
  1. NO BALL card: night, chalk headline, three lime chevrons charging in, lime bottom strip "FREE HIT NEXT BALL ▶▶▶".
  2. Pinned strip: solid lime, "FREE HIT / Only a run out counts", chevrons marching.
  3. Result: the SIX (or other) card wears a slanted "▶▶ FREE HIT" tape in the corner.
- **Hat-trick, 2 steps.**
  1. Pinned strip: solid blaze, "ON A HAT-TRICK", two night wicket dots and a pulsing dashed third, "Bowler · next ball".
  2. Full splash on the third wicket: blaze card with a ghost "3", the same three dots (two there, the third slams in with a lime burst and a shake), a lime bar shooting out, and a night strip naming the three victims.


## Light theme

`light/` holds the same files for the light theme (white and mint cards, deep-green text;
six, wickets and hat-trick look the same). See `light/README.md`.
