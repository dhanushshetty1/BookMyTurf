---
title: "Owner: venues, courts, prices and slots"
reviewed: 2026-12-07
audience: [owner, admin]
covers:
  - server/src/modules/turf/turf.service.js
  - client/src/pages/owner/OwnerTurfs/OwnerTurfs.tsx
  - client/src/pages/owner/components/ManageSlotsModal
  - mobile/src/components/owner/ManageSlotsSheet.tsx
  - mobile/src/components/owner/CourtFormSheet.tsx
  - mobile/src/components/owner/VenueLiveMoment.tsx
  - client/src/pages/owner/components/VenueLiveMoment/VenueLiveMoment.tsx
---
- My venues (website) or My Turf (app) is where owners edit the venue (name, area, address, hours, facilities, photos, map link, phone) and its courts.
- Each court has a sport, a weekday price per hour, an optional weekend price, and optionally half-court booking with its own prices. A cricket ground can be linked with a football court that shares the same ground, so booking one blocks the other.
- Players can only book slots the owner has opened. Open slots with Manage slots: choose the dates, days of the week, opening and closing times and slot length, then generate. Generating again never duplicates slots.
- When a new venue first has courts with slots players can book, a "You're live" screen shows once (per phone or browser) with how many courts take bookings, the first slot, and the booking link to share.
- To close a day (a holiday) or a time range, block it in Manage slots. A single slot can also be blocked or reopened from the day board. A day or range that already has an active booking cannot be blocked: cancel those bookings first (players who paid online are refunded in full), then block.
- A court can be paused (taken out of booking) without deleting it.
- Court sets group many identical courts: see the court sets article.
