---
title: "Owner: bookings and walk-ins"
audience: [owner, admin]
covers:
  - server/src/modules/booking/booking.service.js
  - client/src/pages/owner/OwnerBookings/OwnerBookings.tsx
  - mobile/src/components/owner/OwnerBookingsList.tsx
  - mobile/src/components/owner/OfflineBookingSheet.tsx
  - mobile/src/components/owner/OwnerMoments.tsx
  - client/src/pages/owner/components/OwnerMoments/OwnerMoments.tsx
reviewed: 2026-12-07
---
- The Bookings screen lists bookings at the owner's venues, newest first, with the customer's name and phone number, court, time, amount and status. Older bookings load further down.
- Walk-in (offline) bookings: for customers who book by phone or at the counter and pay at the venue. Add one from Bookings: pick the court, date and free slot, enter the customer's name and phone, and save. It blocks the slot for online players straight away and is tagged Walk-in. A "Booked in" screen then shows the customer, court, time and the amount to collect at the venue, with what was earned and games played today; Send receipt shares a receipt (venue, court, time, amount, booking code) by WhatsApp or message, and Add another walk-in opens the form again.
- An owner can cancel a booking from its details and picks a reason: Rain, Maintenance, Venue closed or Other. The player sees the game as "Called off" with that reason, and a player who paid online gets a full refund automatically.
- Tags in the list: Walk-in, Checked in, Called off (with the venue's reason), Cancelled by player. owner_bookings gives checkedIn, cancelledBy and reason.
- Players show their entry pass (QR code and booking code) at the venue; check them in from Today.
- A walk-in can also start from the day board: tap an open slot and "Add walk-in here", and the form opens on that court, day and time.
