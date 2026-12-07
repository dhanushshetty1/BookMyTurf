# Turf Arena – Gate and account moments (screens 29–41)

Thirteen more full-screen moments, each in dark and light mode, with small-phone versions of 29–32
and 34. They carry on from `../payment-moments` (01–20) and `../more-moments` (21–28) and use the
same frame: status tape, slanted emblem, chip, big headline with a coloured full stop, a card, and
the actions pinned to the bottom.

Live design canvas (editable, real fonts): https://claude.ai/artifact/Nnhj34CAfXj4Whnkxku9Pu

## Used in the app

All thirteen are built, in the app and on the website, with the app's own colours and fonts
(`mobile/src/components/ui/theme.ts`), not the exact values in the images. Paths are under
`mobile/src/` and `client/src/`.

| Screen | Where it shows | Code |
|---|---|---|
| 29 Gate · Checked in | Owner's Today, after scanning (app) or typing (website) a valid pass | `components/owner/GateScanMoment.tsx`, `utils/gateScan.ts`; website `pages/owner/components/GateScanMoment/` |
| 30 Gate · Already in | The pass was already checked in today: first check-in time and how long ago | same |
| 31 Gate · Too early | Check-in hasn't opened: the time it opens, who and which court | same |
| 32 Gate · Not valid | Cancelled, not paid, game over, booked for another venue, or code not found | same; server `booking/check-in.repo.js` sends the reason |
| 33 No internet | The phone or computer is offline (27 "Back soon" is for the server). Closes itself when back | `components/launch/AppHealthGate.tsx`, `lib/appHealth.ts`; website `features/health/` |
| 34 Gate's open | Once per game when check-in opens (an hour before): countdown, venue, Show entry pass, Directions | `components/booking/GateOpen.tsx`; website `BookingMoments.tsx` (`GateOpenMoment`) on My bookings |
| 35 Welcome in | Once, after sign-in, when a TurfArena new-player offer is waiting | `components/offers/PlayerOfferMoments.tsx` (both) |
| 36 Unlocked | Once per earned loyalty reward: the card filled, reward, where, use by | same; server `GET /offers/rewards` |
| 37 In review | After sending the owner form, and when opening it again while it waits | `components/owner/ApplicationMoment.tsx`, `app/owner-apply.tsx`; website `pages/OwnerOnboarding/` |
| 38 You're in | Opening the emailed registration link (then the form), or the owner form once approved | same, and `app/owner-register.tsx` |
| 39 Not this time | The owner form after a rejection: the admin's note as a list, Fix and reapply | same; server `GET /owner-onboarding/applications/:id` |
| 40 Signed out · password changed | A device signed out because the password changed elsewhere (or was reset with a code) | `components/launch/SignedOut.tsx`; website `pages/Login/SignedOutMoment.tsx` |
| 41 Signed out · by TurfArena | Support set a temporary password or signed the account out everywhere | same; server `auth.middleware.js` sends the reason |

Changed from the designs, on purpose:

- **29–32** say "OWNER", not "OWNER · GATE 1": venues have no gates in TurfArena. On the website the
  main button is "Check next" (the code is typed there, not scanned).
- **30** has "Let them in" and "View booking" instead of "Let them in again" and "Scan history"
  (scans aren't kept as a history). "View booking" opens Bookings searched for that code.
- **31** "Allow early entry" shows only on the day of the game; the server checks it too.
- **32** "Find booking" opens Bookings searched for the code. It never names the other venue.
  Besides the three reasons in the design it also says "Not paid" and "Game already over".
- **33** can be closed (the app keeps working with what's saved) and has no "Show entry pass" on the
  website, which doesn't keep passes offline.
- **34** shows the venue and address instead of "Gate 1 · Main entrance · 1.2 km away" (no gates, and
  the app doesn't track where the player is).
- **35** says "Any venue" plus the end date instead of "Valid 30 days" (offers end on a date).
- **36** says "Unlocked" rather than "On us": a loyalty reward is a discount the venue or TurfArena
  sets, not always a free game. It shows the reward, where and until when instead of "Worth up to".
- **37** has "Done" only: there is no separate application page or support inbox. The card shows the
  steps and that the decision comes by email (there are no SMS updates).
- **38** has no "Add bank account" step: payouts are handled by the TurfArena team outside the app.
  Its steps are create the owner account, add courts and slots, add photos.
- **39** lists the admin's rejection note, one point per line (the admin form now says the applicant
  sees it). "Not now" replaces "Talk to our team" for the same reason as 37.
- **40** shows no device ("Chrome · Windows"): the server doesn't record devices. "This wasn't me"
  opens Forgot password.
- **41** doesn't mention a wallet (there is none) and has "Not now" instead of "Why did this happen?":
  the reason is on the card.

## Built without a design (round 5)

Three more moments, made in the same frame from the app's own parts. There are no images for them
yet; if designs are made later, add them to `dark/` and `light/` as 42–44.

| Screen | Where it shows | Code |
|---|---|---|
| 42 All set (password changed) | The device that changed its password, in Profile or with an emailed code. Others get 40 | app `components/launch/AccountMoments.tsx`; website `components/account/AccountMoments.tsx` |
| 43 Goodbye (account deleted) | After a player deletes their account (app only: the website has no delete account) | app `components/launch/AccountMoments.tsx` |
| 44 You're live | Once per venue, on the owner's home, when a venue registered in the last 30 days first has courts with slots players can book this week. Courts taking bookings, first slot, booking link | app `components/owner/VenueLiveMoment.tsx`; website `pages/owner/components/VenueLiveMoment/`; rule in `utils/accountMoments.ts` |

44 shows no count of open or unsold slots (owner screens show only positive numbers).

## What's in this folder

| Folder | Contents |
|---|---|
| `dark` | 13 screens, 390×844 |
| `light` | The same 13 screens in light mode |
| `small-phones` | 29–32 and 34 at 360×640, in `dark` and `light` |
| `Overview dark.png`, `Overview light.png`, `Overview small phones.png` | Every screen side by side |
| `source` | The canvas files (`.dc.html`). They open in the Claude design canvas, not as standalone web pages. |

Names, prices, times and references in the images are sample values. Money is "Rs" and times are IST.
