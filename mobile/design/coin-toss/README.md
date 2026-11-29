# TurfArena · Coin toss

Full-screen coin toss before a match. Open `coin-toss.html` in a browser (keep
`ta-mark.png` beside it: it is the logo on the heads side; fonts load from Google Fonts).

This is a design reference: the app builds it natively in
`src/features/match-scoring/components/toss/` (`CoinToss.tsx`, `Coin.tsx`) and does not
bundle this folder. The app's copy of the logo is `assets/ta-mark.png` (the same file).

## Flow

Pick HEADS / TAILS → FLIP THE COIN (1.6 s 3D flip, random result) → HEADS! / TAILS! slam →
the winner picks BAT / BOWL FIRST → FLIP AGAIN.

## In the app

- Opened from match setup, step 3 (**Toss in app**). The result fills in the same
  "Won the toss" and "Chose to" answers as the manual pickers, which stay for a toss done
  with a real coin.
- Real team names and the booked court and venue replace the placeholders. The swap
  button next to "… CALL" changes which team calls (Team B by default).
- After bat or bowl is picked, "X WILL BAT FIRST" shows for a moment and setup returns.
  Close (X or back) leaves setup unchanged.
- Buttons are the app's own slanted buttons; the screen lays out by flex so it fits short
  and tall phones (the coin's flight is lower on short screens).
- Palette: Night `#06140E`, Deep `#12372A`, Turf `#1B8A4B`, Lime `#C6FF3D`, Chalk `#F4F7F2`.
- *Reduce motion* on the phone skips the spin and the result motion and shows the result.

## Light theme

`light/coin-toss.html` is the light version (paper pitch, mint glow); the coin itself is unchanged.
