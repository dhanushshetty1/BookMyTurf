---
title: Live cricket scoring and watching
reviewed: 2026-12-06
audience: [player, admin]
covers:
  - mobile/src/features/match-scoring/fullTime.ts
  - client/src/pages/Live/LiveMatch.tsx
  - server/src/modules/live-match/live-match.service.js
  - mobile/src/features/match-scoring
  - mobile/src/app/watch/index.tsx
  - client/src/pages/Live/LiveHome.tsx
---
- The player who booked a cricket game can score it live in the app, ball by ball, from about half an hour before the game. Players' names are typed in; they do not need accounts.
- The score is saved on the scorer's phone first, so no ball is lost without internet; it uploads when the phone is online.
- Each scored match gets a six-character code. Anyone signed in can watch with the code: in the app under Watch, or on the website under Live. Watching is read-only, and the scorecard stays available afterwards.
- When a match ends while it is being scored or watched, a "Full time" screen shows both totals, who won and by how much, and the top performer (most runs, plus extra for each wicket; there is no voted player of the match). Share scorecard sends the result with a link to watch it again. A tie offers the scorer a super over.
- The scorer can continue on another phone by signing in with the same account.
