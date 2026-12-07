---
title: "Admin: the dashboard"
reviewed: 2026-12-07
audience: [admin]
covers:
  - client/src/pages/Admin/Admin.tsx
  - mobile/src/app/admin.tsx
  - server/src/modules/admin/admin.service.js
  - server/src/modules/admin/admin.routes.js
---
- Sections: Overview (needs attention, today, a recent trend, all-time totals), Venues, People, Bookings, Payments (payments and refunds), Offers, Owner requests, Activity log, Settings and Assistant. The same dashboard is in the app.
- A super admin can do everything. A staff admin can read every section except Owner requests, the Activity log and the Assistant section, and can cancel bookings; every other change is for the super admin.
- Every change made from the dashboard is written to the Activity log with who made it.
- Venues: open, put under maintenance, or hide a venue; pause single courts.
- People: suspend or restore an account, change a role, add an owner or a staff admin, send a password reset code (or give a one-time temporary password if email fails), sign someone out on every device, delete an account. Nobody can change their own account or another super admin's.
- Bookings: search and cancel (a paid online booking is refunded in full).
- Owner requests: approve an application to send the owner a registration link, or reject it.
