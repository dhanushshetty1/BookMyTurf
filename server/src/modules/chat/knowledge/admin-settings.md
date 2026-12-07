---
title: "Admin: platform settings"
reviewed: 2026-12-07
audience: [admin]
covers:
  - server/src/core/config/platform-settings.js
  - client/src/pages/Admin/sections/Settings.tsx
  - mobile/src/components/admin/AdminSettings.tsx
---
- Settings holds the platform rules the super admin can change without a new app release: the booking window, the player cancel cutoff, how many free reschedules each booking gets (zero switches rescheduling off), the oldest app version allowed (older apps must update first; off lets every version in; the website is not affected), the platform fee, prices ending in 9 after percent offers, and the assistant (on or off, its model, messages per person per day, and a daily spend limit).
- The refund steps (how much players get back depending on how early they cancel) are set in Settings; what owners may offer (kinds and largest discounts) is set in Offers.
- A change applies within a minute everywhere and is written to the Activity log. Each setting can go back to its default.
- Money settings are shown with "Rs" first. Setting the assistant's daily spend limit to zero means no limit.
