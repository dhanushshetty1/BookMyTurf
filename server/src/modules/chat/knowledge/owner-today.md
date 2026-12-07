---
title: "Owner: the Today screen, gate check-in and earnings"
reviewed: 2026-12-07
audience: [owner, admin]
covers:
  - server/src/modules/booking/owner-overview.repo.js
  - server/src/modules/booking/check-in.repo.js
  - client/src/pages/owner/OwnerToday
  - mobile/src/components/owner/OwnerToday.tsx
  - mobile/src/components/owner/PassScanner.tsx
  - mobile/src/components/owner/GateScanMoment.tsx
  - mobile/src/utils/gateScan.ts
  - mobile/src/components/owner/DayBoard.tsx
  - client/src/pages/owner/OwnerDayBoard/OwnerDayBoard.tsx
---
- Today is the owner's first screen: today's games in time order (who, which court, when, amount, playing now / up next / finished), what the venue earned today, and the last seven days.
- Gate check-in (on Today): in the app, tap "Scan entry pass" and scan the player's QR, or type the booking code and tap Check in; the website takes the code. A full screen gives the answer: "Checked in" (green, let them in), "Already in" (amber, the pass was used earlier today, with the first check-in time), "Too early" (grey, check-in hasn't opened yet, with the time it opens) or "Not valid" (red, do not let them in, with the reason: booking cancelled, not paid, game already over, booked for another venue, or code not found). Checked-in games are tagged Checked in (owner_today gives checkedIn).
- On those screens: "Undo check-in" takes back a check-in made by mistake; "Allow early entry" (on Too early, on the day of the game only) checks the player in before check-in opens; "View booking" / "Find booking" opens Bookings searched for that code; "Scan next" goes back to the camera (on the website, back to the code box). The assistant can't check passes in or undo them: it points the owner to Today.
- Earnings count confirmed games on the day they are played. Walk-in and online bookings count together.
- When a platform offer gave a player a discount, the venue still earns its full price.
- Online payments reach owners after the platform fee. Payouts and statements are handled by the TurfArena team outside the app for now.
- Day board (Today, "Day board"; on the website also in the sidebar): every court of the venue side by side with the day's times down the side. Each slot shows who booked it and whether online or walk-in, checked in, awaiting payment, blocked, or open; "In use" means a linked court that shares the ground has the game. Days from yesterday to about two weeks ahead. Tap a game for its entry code, Check in, or Find in Bookings; tap an open slot to add a walk-in there or block it; tap a blocked slot to reopen it. It shows no counts of open or unsold slots.
- In the app, until the owner turns notifications on or taps "Not now", Today shows a "Hear about every new booking" card. With notifications on, every new online booking sends one; tapping it opens Bookings with that entry code.
