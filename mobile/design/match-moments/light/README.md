# TurfArena · Light theme

Light versions of the designs, in the same layout as the dark set:

| Light file | Dark twin | Built in the app as |
|---|---|---|
| `design/match-moments/light/…` | `design/match-moments/…` | `LOOKS` / `ART` in `src/features/match-scoring/components/moments/looks.ts` |
| `design/coin-toss/light/coin-toss.html` | `design/coin-toss/coin-toss.html` | `components/toss/CoinToss.tsx` (backdrop glows) |
| `design/launch-splash/light/sport-tiles.html` | `design/launch-splash/Beams.dc.html` | `LIGHT` in `src/components/launch/Splash.tsx` |

`index.html` here shows every light match-moment card animating together. The light logo
(night T, turf-green A) is `assets/ta-mark-light.png`; the coin's heads side keeps the
original mark on its dark face. Fonts load from Google Fonts (Anton, Barlow Condensed).

## Light palette

Paper `#F4F7F2` · Card `#FFFFFF` · Ink `#06140E` · Deep green (text) `#0F6B3A` · Turf `#1B8A4B`
· Lime `#C6FF3D` (fills/bands only, never text on light) · Mint gradient `#D9F5A6 → #F2F9E6`
· Coral `#FF6B5A` (wickets) · Blaze `#FF5A1F` (hat-trick only).

Rule: on light surfaces lime is a fill with dark text on it; green text uses `#0F6B3A` for
contrast. In code that is `colors.primary` (the lime fill) vs `colors.accent` (lime in dark,
`#0F6B3A` in light). Sizes and motion are identical to the dark set. Names and scores are
placeholders.
