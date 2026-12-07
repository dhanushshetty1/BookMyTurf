# Turf Arena – More moments (screens 21–28)

Eight more full-screen moments, each in dark and light mode. They carry on from `../payment-moments`
(screens 01–20) and use the same frame: status tape, slanted emblem, chip, big headline with a
coloured full stop, a card, and the actions pinned to the bottom.

## Used in the app

All eight are built, in the app and on the website, with the app's own colours and fonts
(`mobile/src/components/ui/theme.ts`), not the exact values in the images.

| Screen | Where it shows | Code |
|---|---|---|
| 21 Cancelled by player | Right after a player cancels a paid booking: paid, cancellation fee, what comes back, expected date | `BookingMoments.tsx` (`CancelledMoment`) |
| 22 Refund in progress | "Track refund", or opening a cancelled booking: cancelled → sent by TurfArena → with your bank → in your account | `BookingMoments.tsx` (`RefundMoment`) |
| 23 Refund failed | The same screen when a refund is stuck ("Held up"): the money is safe, our team sends it again | `BookingMoments.tsx` (`RefundMoment`) |
| 24 Owner · Walk-in booked | After the owner saves a walk-in: who, court, time, amount to collect, today so far, Send receipt | `OwnerMoments.tsx` (`WalkInMoment`) |
| 25 Owner · Offer is live | After the owner creates an offer: the deal, code, dates, Share offer | `OwnerMoments.tsx` (`OfferLiveMoment`) |
| 26 Cricket · Full time | When a match ends while it is scored or watched: totals, winner, top performer, Share scorecard | `FullTimeMoment.tsx`, `fullTime.ts` |
| 27 Server unreachable | The server doesn't answer although the phone is online: retries every 30 s; the app opens the next saved entry pass | `AppHealthGate.tsx`, `lib/appHealth.ts`; website `features/health/` |
| 28 App update needed | The app is older than "Oldest app version allowed" (admin Settings): Update now, saved pass still opens | `AppHealthGate.tsx`, server `app-version.middleware.js` (app only: the website is always current) |

Changed from the designs, on purpose:

- **23** offers no wallet and no "another UPI ID" form. A TurfArena wallet would hold players' money
  (RBI prepaid-instrument rules), and sending money to a new UPI ID needs a payout product. Stuck
  refunds are finished by the TurfArena team from the admin dashboard; the screen says so and offers Get help.
- **24** shows earnings and games today, but not "slots open": owner screens show only positive numbers.
  It says "Pay at venue · To collect" because the app doesn't record how a walk-in paid.
- **25** shows the most off a booking, the end date and the venue instead of "slots covered this month".
- **26** says "Top performer" (most runs, plus 20 for each wicket) rather than "Player of the match",
  which nobody picks, and has no "Watch highlights" (there is no video).
- **27** has no "Service status" button (there is no status page).
- **28** has no "What's new" list; it shows the version needed and the store instead.

## What's in this folder

| Folder | Contents |
|---|---|
| `dark` | 8 screens, 390×844 |
| `light` | The same 8 screens in light mode |
| `Overview - Dark and light.png` | All 16 side by side |
| `source` | The canvas files (`.dc.html`). They open in the Claude design canvas, not as standalone web pages. |

Names, prices, times and references in the images are sample values.
