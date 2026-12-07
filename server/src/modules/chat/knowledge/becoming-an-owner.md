---
title: Listing a venue (becoming an owner)
audience: [player, admin]
covers:
  - server/src/modules/owner-onboarding/owner-onboarding.service.js
  - mobile/src/app/owner-apply.tsx
  - client/src/pages/OwnerOnboarding/OwnerApplication.tsx
  - mobile/src/components/owner/ApplicationMoment.tsx
  - client/src/pages/OwnerOnboarding/ApplicationMoment.tsx
reviewed: 2026-12-07
---
- Venue owners apply with the "Own a turf? List your venue" form (in the app's Profile tab, or on the website).
- The TurfArena team reviews the application. The phone or browser that sent it remembers it: opening the owner form again shows where it stands, "In review", "You're in" (approved) or "Not this time".
- If it is approved, the owner gets an email with a one-time registration link that expires after a while. Opening the link shows "You're in" with the steps left (create the owner account, add courts and slots, add photos), then the registration form. In the app the link can also be pasted on the registration screen.
- If it isn't approved, "Not this time" lists what to fix (from the team's note). "Fix and reapply" fills the form in again to correct and send.
- After registering, the owner adds their venue, courts and prices, and opens slots for players to book.
