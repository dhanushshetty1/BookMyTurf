---
title: Your account and signing in
audience: [player, owner, admin]
covers:
  - server/src/modules/auth/auth.service.js
  - server/src/modules/auth/password-reset.service.js
  - server/src/modules/auth/account-deletion.service.js
  - server/src/core/middlewares/app-version.middleware.js
  - mobile/src/lib/appHealth.ts
  - server/src/core/middlewares/auth.middleware.js
  - mobile/src/components/launch/SignedOut.tsx
  - client/src/pages/Login/SignedOutMoment.tsx
  - mobile/src/components/launch/AccountMoments.tsx
  - client/src/components/account/AccountMoments.tsx
reviewed: 2026-12-07
---
- Sign-up is for players and needs an email address, verified with a one-time code sent by email.
- Forgot password: on the sign-in screen tap "Forgot password?", enter the email, and use the code from the email to set a new password.
- Changing the password signs the account out on every other device. The device it was changed on (in Profile, or with an emailed code) stays signed in and shows "All set".
- A device that was signed out shows a "Signed out" screen saying why: the password was changed on another device (or reset with a code), TurfArena support set a new password, or support signed the account out everywhere. Bookings and payments are not affected. "Sign in again" opens sign-in; after a password change the player can tap "This wasn't me" to set a new password with an emailed code.
- Players can delete their account in the app's Profile tab (with their password). A "Goodbye" screen confirms it: name, email and phone are removed, venues keep past bookings without those details, and the person can sign up again any time.
- "Update needed" (app only): when the app is older than the oldest version TurfArena allows, it asks the player to update from the store before booking or paying. Bookings are safe, and the next entry pass saved on the phone still opens from that screen.
- "Back soon": when TurfArena's servers aren't answering (and the phone is online), the app and website say it is on TurfArena's side, retry on their own, and the app can still open the next saved entry pass. Nothing booked or paid changes.
- "You're offline": when the phone or computer itself has no internet, the app and website say so. Booking and paying wait; the screen closes on its own when the connection is back, and in the app "Show entry pass" still opens the next saved pass.
- TurfArena never asks for passwords, OTPs, card numbers or UPI PINs in chat or by phone.
