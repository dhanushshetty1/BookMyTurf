---
title: "Admin: payments and stuck refunds"
reviewed: 2026-12-07
audience: [admin]
covers:
  - client/src/pages/Admin/sections/Payments.tsx
  - server/src/modules/payment/refund.service.js
  - server/src/modules/admin/admin.service.js
---
- Refunds run automatically through Razorpay and are retried a few times. Those Razorpay could not complete show as needing attention on the Overview and in Payments (filter: refunds needing attention).
- For a stuck refund, a super admin can check it again with Razorpay (it updates if Razorpay has finished it), or mark it paid by hand after paying the player another way, with a note. Both are logged.
- Payments shows each payment's amount, status, platform fee and owner share, and the refund state.
