---
title: "Owner: creating offers"
reviewed: 2026-12-07
audience: [owner, admin]
covers:
  - client/src/pages/owner/OwnerOffers
  - mobile/src/components/owner/OwnerOffers.tsx
  - mobile/src/components/owner/OwnerMoments.tsx
  - server/src/modules/offer/offer.service.js
---
- Owners create offers for their venues on the Offers screen: choose the kind (coupon code, loyalty reward, new player, happy hours, longer booking), the venue, the discount (flat rupees or a percent with a largest saving), and optional limits (minimum amount, sports, dates, total uses, uses per player).
- Which kinds owners may create, and the largest discount allowed for each, are set by TurfArena; the Offers screen and owner_offers show the current limits.
- After saving a new offer, a "Live now" screen (or "All set" when it starts later) shows the deal, its code and end date, with Share offer to send it to players (with the code) and Edit offer.
- Offers start straight away (or on their start date). Owners can pause, edit or end an offer. Ended offers stay in the list for the bookings that used them.
- Offers made by owners are paid by the venue. Coupon codes can be shown on the venue page or kept private to share with regulars.
