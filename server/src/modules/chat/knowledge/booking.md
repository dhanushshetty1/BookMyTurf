---
title: Booking a slot and paying
reviewed: 2026-12-07
audience: [player, owner, admin]
covers:
  - client/src/pages/TurfDetails/TurfDetails.tsx
  - client/src/components/booking/PaymentResult/PaymentResult.tsx
  - mobile/src/components/booking/PaymentResult.tsx
  - mobile/src/app/turf/[id]/book.tsx
  - mobile/src/components/booking/CartSheet.tsx
  - server/src/modules/payment/payment.service.js
  - server/src/modules/booking/booking.repo.js
---
- Players find a venue on the Home or Venues screen, open it, pick a court (or a court set), pick a date, and tap the free times they want. Several slots can be booked together in one checkout.
- Before paying, the screen shows the total with the best offer already applied. A coupon code can be typed at checkout.
- Payment is online through Razorpay (UPI, cards, net banking). The booking is confirmed once the payment succeeds; the player then sees it under Bookings with its entry pass (booking code).
- During checkout the chosen slots are held for a few minutes. If the payment is not finished in time, the hold ends and the slots are free again; nothing is charged for an unfinished checkout.
- If money was taken but the booking did not confirm, it is refunded automatically; the player can see the state under Bookings.
- After checkout a full screen shows how it went: Game on (booked, with a button to the entry pass), Failed or Paused (nothing booked; the times stay in the list and Try again / Resume payment pays for them), Covered (paid after the hold ran out; the refund is automatic), or No signal / Hold tight (the app could not confirm the payment yet). In the last case the player should not pay again: Check again asks once more, and the result also shows under Bookings.
- Players can book only dates inside the booking window (how many days ahead is set by the platform) and only slots the venue has opened.
- Prices are set by each venue owner: weekday, weekend and, where allowed, half-court prices. Some slots have happy-hours prices.
- Half-court: where a court allows it, a player can book half the court. Two half bookings fill a slot.
- After a booking in the app, the phone asks once to allow notifications: game reminders, plus updates such as "You're booked", a called-off game or a refund (see the notifications article).
