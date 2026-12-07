---
title: Your bookings, entry pass, check-in and rescheduling
reviewed: 2026-12-07
audience: [player]
covers:
  - client/src/pages/Dashboard/Dashboard.tsx
  - mobile/src/app/(tabs)/account.tsx
  - mobile/src/components/booking/BookingRow.tsx
  - server/src/modules/booking/check-in.repo.js
  - server/src/modules/booking/reschedule.repo.js
  - mobile/src/components/booking/RescheduleSheet.tsx
  - client/src/components/booking/RescheduleModal/RescheduleModal.tsx
  - mobile/src/components/booking/moments/BookingMoments.tsx
  - client/src/components/booking/moments/BookingMoments.tsx
---
- The Bookings tab (in the app) or My Bookings (on the website) lists upcoming games first and past games below.
- Opening a booking shows the entry pass (a QR code and the booking code) to show at the venue, the venue's address and directions, the courts and times, what was paid and saved, and the Cancel button while cancelling is still allowed.
- A booking still at checkout shows as payment pending until the payment finishes or the hold ends.
- The app reminds players before their game.
- Check-in: at the venue, staff scan the pass's QR or type its booking code. Check-in opens shortly before the game; when it does, a "Gate's open" screen shows once with a countdown to kick-off, the venue's address, Show entry pass and Directions. With the pass open, the screen switches to "You're in" with a countdown to kick-off, and the booking then shows Checked in. my_bookings gives checkedInAt.
- Reschedule: a single booking (one time) can be moved for free to another free time at the same venue and sport with the same price, until the cancel cutoff and before check-in. The player opens the booking and taps Reschedule, picks a day and time, and sees a "Moved" screen; the booking code and pass stay the same. The number of free reschedules per booking is in get_policies (reschedulesPerBooking); reschedule_options says whether one booking can move and lists free times on a day. The assistant cannot reschedule itself: it points the player to the Reschedule button. Bookings with several slots can't be rescheduled: cancel and book again (refund rules apply).
- A rescheduled booking shows Moved in the list; my_bookings gives movedFrom (the old time).
- When the venue calls a game off, the booking shows "Called off" with the venue's reason (for example rain or maintenance) and the full refund's progress. my_bookings gives cancelledBy and venueReason.
- After a player cancels, a "Cancelled" screen shows what was paid, any cancellation fee, what comes back and the expected date. Opening a cancelled booking with a refund shows where the refund is ("On its way", "Refunded", or "Held up" when it needs our team); see the cancellations and refunds article.
