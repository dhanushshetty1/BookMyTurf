---
title: Cancelling and refunds
reviewed: 2026-12-07
audience: [player, owner, admin]
covers:
  - server/src/modules/payment/refund-policy.js
  - server/src/modules/payment/refund.service.js
  - server/src/modules/booking/booking.repo.js
  - mobile/src/components/booking/BookingDetailsSheet.tsx
  - client/src/components/booking/BookingDetailsModal/BookingDetailsModal.tsx
  - mobile/src/components/booking/moments/BookingMoments.tsx
  - client/src/components/booking/moments/BookingMoments.tsx
  - mobile/src/utils/bookingMoments.ts
---
- Players cancel from their booking (Bookings, then open the booking, then Cancel). Before confirming, the screen shows exactly how much will come back.
- How much comes back depends on how long before the game they cancel, by refund steps the platform sets. Cancelling is allowed until the cancel cutoff before the game. The current steps and cutoff are always in get_policies; for one booking, cancellation_preview gives the exact amount.
- A booking with several slots is cancelled as a whole.
- When the venue or a TurfArena admin cancels a booking, the player always gets a full refund. Venues pick a reason (Rain, Maintenance, Venue closed or Other); the player sees the game as "Called off" with that reason and the refund's progress.
- After cancelling, the player sees a "Cancelled" screen with what was paid, any cancellation fee, what comes back, where it goes (how they paid) and the expected date.
- Track refund (from that screen, or by opening the cancelled booking) shows where the refund is: booking cancelled, refund sent by TurfArena, with your bank, in your account, with the expected date and the refund reference to give the bank if it doesn't show. my_bookings gives the refund state, sentToBankOn and reference.
- If a refund doesn't go through (for example the UPI ID or account has closed), the screen says "Held up": the money is safe and the TurfArena team sends it again. The player can tap Get help to say where to send it. There is no TurfArena wallet.
- Instead of cancelling, a single booking can usually be rescheduled for free to another time at the same price (see reschedule_options and get_policies).
- Refunds go back to the original payment method through Razorpay automatically. After a refund is processed, banks usually take a few working days to show it.
- If a refund gets stuck, the TurfArena team sees it in the admin dashboard and completes it.
- Walk-in bookings paid at the venue are settled with the venue, not refunded online.
- In the app, the player gets a notification when the venue or TurfArena calls off a paid game ("Game called off") and when the refund is sent or held up (see the notifications article). Their own cancel does not send one.
