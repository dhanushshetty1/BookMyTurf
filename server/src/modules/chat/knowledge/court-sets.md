---
title: Court sets (book a time, get any free court)
audience: [player, owner, admin]
covers:
  - server/src/modules/turf/court-set.utils.js
  - mobile/src/components/turf/CourtSetTimes.tsx
  - mobile/src/components/owner/CourtSetCard.tsx
  - client/src/pages/owner/components/CourtSetModal
---
- Venues with many identical courts of one sport (often tennis, pickleball or badminton) list them as a court set, for example "Tennis courts".
- Players pick a time for the set, not a particular court. Checkout gives them a free court of the set; for several hours in a row it keeps the same court when it can. The entry pass shows which court.
- A court set has one price for every court in it (weekday and weekend).
- Owners create a set once with how many courts it has, then generate slots and block days for the whole set or for single courts in it.
