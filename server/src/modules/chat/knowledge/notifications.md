---
title: Notifications
audience: [player, owner]
covers:
  - server/src/core/services/push-messages.js
  - server/src/core/services/push-outbox.repo.js
  - mobile/src/lib/pushNotifications.ts
  - mobile/src/components/profile/NotificationsGroup.tsx
  - mobile/src/components/owner/NotifyNudge.tsx
  - mobile/src/lib/reminders.ts
reviewed: 2026-12-07
---
- Notifications are an app feature; the website does not send them. Emails still go out for bookings, cancellations and refunds.
- Players get a notification when a booking is confirmed, when the venue or TurfArena calls off a paid game, when a payment arrived after the slot hold ended (the slot was not booked and the money is sent back), and when a refund is sent or held up. Tapping one opens Bookings.
- Players also get game reminders before each game and a "Play again?" nudge after it. These are set on the phone itself from their bookings.
- Players are not notified about things they just did themselves on screen: their own cancel or reschedule, or a failed payment.
- Owners get a notification for every new online booking at their venue (not for walk-ins they add). Tapping it opens Bookings with that entry code looked up. Owner Today shows a "Hear about every new booking" card until they turn notifications on or tap "Not now".
- To turn notifications on or off: Profile, Notifications. The first time it asks; after that (and to turn them off) it opens the phone's settings.
- Notifications go to the phone the person is signed in on. Signing out stops them on that phone. A password change, or support signing the account out everywhere, stops them on the other phones until the person signs in there again.
- Not getting any? Check Profile, Notifications says On, and that the phone's settings allow TurfArena notifications.
