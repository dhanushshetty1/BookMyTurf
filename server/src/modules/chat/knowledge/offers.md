---
title: Offers and coupon codes
audience: [player, owner, admin]
covers:
  - server/src/modules/offer/offer.rules.js
  - server/src/modules/offer/offer.service.js
  - server/src/modules/offer/offer.engine.js
  - mobile/src/components/offers/PlayerOfferMoments.tsx
  - client/src/components/offers/PlayerOfferMoments.tsx
reviewed: 2026-12-07
---
- Kinds of offer: coupon codes (typed at checkout), loyalty rewards (after a number of played bookings at a venue, the next one is discounted), new-player offers (a player's first bookings), happy hours (chosen days and times), and longer-booking offers (several hours in one booking).
- Venue offers are made by the venue owner and paid by the venue. Platform offers are made by TurfArena, apply at every venue, and are paid by TurfArena (the venue still earns its full price).
- A booking gets at most one offer: checkout picks the one that saves the most automatically. A typed code that saves less than an automatic offer is accepted but the bigger offer is used.
- Offers can have limits: a minimum amount, sports, dates, a total number of uses and uses per player. A cancelled booking gives its use back.
- Players see offers on venue cards, on the venue page, as struck-through prices on happy-hours slots, and on the Home screen for platform offers. After paying, the booking shows how much they saved.
- New players with a TurfArena new-player offer waiting see a "Welcome in" screen once, after signing in: the offer comes off at checkout automatically, no code needed.
- Loyalty rewards: when a player has played enough games for a reward, an "Unlocked" screen shows once, with the loyalty card filled, the reward, where it can be used (that venue, or any venue for a TurfArena reward) and until when. The next booking there gets it at checkout. my_offers gives the player's rewards with progress (playedThisRound of everyN) and whether one is unlocked.
