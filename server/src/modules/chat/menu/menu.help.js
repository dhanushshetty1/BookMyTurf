// Help answers for the menu, written for people (the knowledge/*.md articles are written for the AI).
// Rules: every number (refund steps, cutoff, booking window, fee, offer limits) comes from the
// live policies passed in as `p`, never written here. `covers` lists the code each topic
// describes and `reviewed` the day it was last checked against that code: `npm run chat:check`
// flags a topic when its code changed later. After checking a topic, set `reviewed` to today.
import { z } from 'zod';
import { buildCard } from '../tools/common.tools.js';
import { ADMINS, EVERYONE, OWNER, PLAYER } from '../tools/shared.js';
import { cardsOf, defineStep, list, money, option, screen } from './menu.kit.js';

const days = (n) => (n === 1 ? '1 day' : `${n} days`);
const offerLimits = (p) => list((p.whatOwnersMayOffer || []).map((r) => {
  if (!r.allowed) return `${r.label}: not allowed right now`;
  const caps = [r.maxPercent != null && `up to ${r.maxPercent}% off`, r.maxRupeesOff != null && `at most ${money(r.maxRupeesOff)} off`].filter(Boolean);
  return `${r.label}${caps.length ? `: ${caps.join(', ')}` : ''}`;
}));

export const HELP_TOPICS = [
  // ── Players ──
  {
    key: 'booking', reviewed: '2026-12-07', title: 'How booking works', roles: PLAYER,
    covers: ['server/src/modules/booking/booking.service.js', 'server/src/core/utils/booking-window.js', 'client/src/pages/TurfDetails/TurfDetails.tsx', 'mobile/src/app/turf/[id]/book.tsx'],
    text: (p) => list([
      'Open a venue, pick a court (or a court set), pick a date, then tap the free times you want. You can book several slots in one checkout.',
      `You can book up to ${days(p.bookingWindowDays)} ahead (today included).`,
      'The total shows the best offer already applied; you can also type a coupon code.',
      'Pay online with UPI, card or net banking. The booking is confirmed once the payment goes through, and it appears under Bookings with your entry pass.',
      'Your slots are held for a few minutes while you pay. If you don\'t finish, they are freed and nothing is charged.',
    ]),
    next: [option('Book a game', 'p.book')],
  },
  {
    key: 'court-sets', reviewed: '2026-12-07', title: 'Court sets (any free court)', roles: PLAYER,
    covers: ['client/src/pages/TurfDetails/CourtSetPanel.tsx', 'server/src/modules/booking/booking.repo.js'],
    text: () => list([
      'Some venues group identical courts (for example tennis or pickleball) into a court set.',
      'You pick a time, not a particular court. Checkout gives you a free court of the set, and keeps the same court for back-to-back hours when it can.',
      'Every court in a set has the same price. Your entry pass shows which court you got.',
    ]),
  },
  {
    key: 'half-court', reviewed: '2026-12-07', title: 'Half-court booking', roles: PLAYER,
    covers: ['server/src/modules/booking/booking.repo.js'],
    text: () => list([
      'Some courts let you book half the court at a lower price.',
      'Two half bookings fill a slot. A slot with one half booked shows as "half court only".',
    ]),
  },
  {
    key: 'paying', reviewed: '2026-12-07', title: 'Paying and payment problems', roles: PLAYER,
    covers: ['server/src/modules/payment/payment.service.js', 'server/src/modules/payment/refund.service.js', 'mobile/src/components/booking/PaymentResult.tsx'],
    text: () => list([
      'Payments go through Razorpay: UPI, cards and net banking.',
      'If a payment fails or you close the payment screen, nothing is booked and your times stay in your list. Tap Try again or Resume payment.',
      'If the app says "No signal" or "Hold tight", don\'t pay again. Tap Check again, or look under Bookings: it updates on its own.',
      'If money was taken but the booking did not confirm, it is refunded automatically. You can see the state under Bookings.',
      'A booking still at checkout shows as "payment pending" until you pay or the hold ends.',
      'TurfArena never asks for your password, OTP, card number or UPI PIN in chat or by phone.',
    ]),
    next: [option('My bookings', 'p.bookings', { which: 'upcoming' })],
  },
  {
    key: 'entry-pass', reviewed: '2026-12-07', title: 'Entry pass and check-in', roles: PLAYER,
    covers: ['server/src/modules/booking/check-in.repo.js', 'mobile/src/components/booking/BookingDetailsSheet.tsx', 'client/src/components/booking/BookingDetailsModal/BookingDetailsModal.tsx', 'mobile/src/components/booking/GateOpen.tsx'],
    text: () => list([
      'Every confirmed booking has an entry pass: a QR code and a booking code. Open it from Bookings (in the app) or My Bookings (on the website).',
      'At the venue, show the pass: staff scan the QR or type the code. Check-in opens shortly before your game, and a "Gate\'s open" screen tells you when it does, with Show entry pass and Directions.',
      'Keep the pass open while they check you in: it switches to "You\'re in" with a countdown to kick-off.',
      'Once checked in, the booking can no longer be rescheduled.',
    ]),
    next: [option('My bookings', 'p.bookings', { which: 'upcoming' })],
  },
  {
    key: 'reschedule', reviewed: '2026-12-07', title: 'Reschedule a booking', roles: PLAYER,
    covers: ['server/src/modules/booking/reschedule.repo.js', 'mobile/src/components/booking/RescheduleSheet.tsx', 'client/src/components/booking/RescheduleModal/RescheduleModal.tsx'],
    text: (p) => list([
      'Open the booking and tap Reschedule. Pick a day and one of the free times shown, then confirm.',
      'You can move to any free time at the same venue and sport that costs the same, so there is nothing extra to pay and nothing refunded.',
      p.reschedulesPerBooking > 0
        ? `Each booking can be rescheduled ${p.reschedulesPerBooking === 1 ? 'once' : `${p.reschedulesPerBooking} times`} for free, until the cancel cutoff before the game.`
        : 'Rescheduling is switched off right now. You can still cancel by the refund rules.',
      'Your booking code and entry pass stay the same.',
      'Bookings with several slots can\'t be rescheduled yet: cancel and book again instead (the refund rules apply).',
    ]),
    next: [option('My bookings', 'p.bookings', { which: 'upcoming' })],
  },
  {
    key: 'refunds', reviewed: '2026-12-07', title: 'Cancelling and refund rules', roles: EVERYONE,
    covers: ['server/src/modules/payment/refund-policy.js', 'server/src/modules/booking/booking.repo.js', 'server/src/core/config/platform-settings.js', 'mobile/src/components/booking/moments/BookingMoments.tsx', 'mobile/src/utils/bookingMoments.ts'],
    text: (p) => [
      '**When a player cancels:**',
      list(p.refundPolicy),
      '',
      list([
        'Cancel from the booking (Bookings, open the booking, Cancel). The screen shows the exact amount before you confirm.',
        'A booking with several slots is cancelled as a whole.',
        'If the venue or TurfArena cancels, the player always gets a full refund. When a venue calls a game off (rain, maintenance), the booking shows "Called off" with the reason.',
        'Rather keep the game? A single booking can often be rescheduled for free instead of cancelled.',
        'Refunds go back to the original payment method automatically; banks usually take a few working days to show it.',
        'To see where a refund is, open the cancelled booking (or tap Track refund): it shows when TurfArena sent it, the expected date and the refund reference to give your bank.',
        'If a refund is "Held up" (for example the account you paid from has closed), your money is safe: our team sends it again. Tap Get help to tell us where to send it.',
        'Walk-in bookings paid at the venue are settled with the venue.',
      ]),
    ].join('\n'),
    next: [option('Cancel a booking', 'p.bookings', { which: 'upcoming', for: 'cancel' }), option('Where is my refund?', 'p.refunds')],
  },
  {
    key: 'offers', reviewed: '2026-12-07', title: 'Offers and coupon codes', roles: [...PLAYER, ...OWNER],
    covers: ['server/src/modules/offer/offer.rules.js', 'server/src/modules/offer/offer.service.js', 'mobile/src/components/offers/PlayerOfferMoments.tsx'],
    text: (p) => [
      '**Kinds of offer:**',
      list(p.offerKinds.map((k) => `**${k.label}**: ${k.how}`)),
      '',
      list([
        'A booking gets at most one offer: checkout picks the one that saves the most.',
        'Venue offers are paid by the venue; TurfArena offers apply everywhere and are paid by TurfArena.',
        'Offers can have limits (minimum amount, sports, dates, number of uses). A cancelled booking gives its use back.',
        'New players see a "Welcome in" screen when a TurfArena new-player offer is waiting: it comes off at checkout, no code needed.',
        'Loyalty rewards: after enough played games, an "Unlocked" screen says the next booking is discounted (at that venue, or anywhere for a TurfArena reward). It is applied at checkout.',
      ]),
    ].join('\n'),
  },
  {
    key: 'app-trouble', reviewed: '2026-12-07', title: '"Update needed", "Back soon" or "You\'re offline"', roles: EVERYONE,
    covers: ['server/src/core/middlewares/app-version.middleware.js', 'mobile/src/lib/appHealth.ts', 'mobile/src/components/launch/AppHealthGate.tsx', 'client/src/features/health/ServerDownScreen.tsx'],
    text: () => list([
      '**You\'re offline**: your phone or computer has no internet. Booking and paying wait until you\'re back; the screen closes by itself when the connection returns. In the app, Show entry pass still opens your next saved pass.',
      '**Update needed** (app only): this version of the app is too old to book or pay. Tap Update now and update from the store. Your bookings are safe, and your next entry pass still opens from that screen.',
      '**Back soon**: TurfArena\'s servers aren\'t answering. It\'s on our side, not your phone. Nothing booked or paid has changed; the screen tries again on its own, and in the app you can still open your next saved entry pass.',
    ]),
  },
  {
    key: 'notifications', reviewed: '2026-12-07', title: 'Notifications', roles: [...PLAYER, ...OWNER],
    covers: ['server/src/core/services/push-messages.js', 'mobile/src/lib/pushNotifications.ts', 'mobile/src/components/profile/NotificationsGroup.tsx', 'mobile/src/components/owner/NotifyNudge.tsx', 'mobile/src/lib/reminders.ts'],
    text: () => list([
      'The TurfArena app sends a notification when your booking is confirmed, when the venue or TurfArena calls off your game, and when your refund is sent or held up. It also reminds you before each game.',
      'Venue owners get one for every new online booking. Tapping it opens Bookings with that entry code.',
      'Turn them on or off in the app: Profile, Notifications. If you said no before, it opens your phone\'s settings.',
      'They go to the phone you are signed in on. Signing out stops them on that phone; changing your password stops them on your other phones.',
      'The website does not send notifications. Emails still come for bookings, cancellations and refunds.',
    ]),
  },
  {
    key: 'account', reviewed: '2026-12-07', title: 'Account and password', roles: EVERYONE,
    covers: ['server/src/modules/auth/auth.service.js', 'server/src/modules/auth/account-deletion.service.js', 'mobile/src/components/profile/AccountSheets.tsx', 'server/src/core/middlewares/auth.middleware.js', 'mobile/src/components/launch/SignedOut.tsx', 'mobile/src/components/launch/AccountMoments.tsx'],
    text: () => list([
      'Forgot your password? On the sign-in screen tap "Forgot password?", enter your email and use the code we send to set a new one.',
      'Changing your password signs you out on every other device. The device you changed it on stays signed in and shows "All set".',
      'A "Signed out" screen says why a device was signed out: the password was changed on another device, or TurfArena support signed the account out. Your bookings are safe; sign in again to carry on.',
      'Signed out because the password changed and it wasn\'t you? Tap "This wasn\'t me" to set a new password with a code sent to your email.',
      'Players can delete their account in the app: Profile, Delete account (the password is needed). A "Goodbye" screen confirms it; you can sign up again any time.',
      'TurfArena never asks for passwords, OTPs, card numbers or UPI PINs.',
    ]),
  },
  {
    key: 'become-owner', reviewed: '2026-12-07', title: 'List your venue on TurfArena', roles: PLAYER,
    covers: ['server/src/modules/owner-onboarding/owner-onboarding.service.js', 'client/src/pages/Register/Register.tsx', 'mobile/src/components/profile/AboutSection.tsx', 'mobile/src/app/owner-apply.tsx', 'client/src/pages/OwnerOnboarding/OwnerApplication.tsx'],
    text: () => list([
      'Apply with the owner form: in the app, Profile, "Own a turf? List your venue"; on the website, the sign-up page, "Apply for an owner account".',
      'The TurfArena team reviews it. Open the owner form again on the same phone or browser to see where it stands: "In review", "You\'re in" (approved) or "Not this time".',
      'Once approved you get an email with a registration link (it expires after a while). If it wasn\'t approved, the screen lists what to fix: tap "Fix and reapply" to send it again.',
      'After registering, add your venue, courts and prices, and open slots for players to book.',
    ]),
  },
  {
    key: 'live-scoring', reviewed: '2026-12-06', title: 'Live cricket scoring', roles: PLAYER,
    covers: ['server/src/modules/live-match/live-match.service.js', 'mobile/src/app/match', 'mobile/src/features/match-scoring/fullTime.ts'],
    text: () => list([
      'The player who booked a cricket game can score it live in the app, ball by ball, from shortly before the game. Player names are just typed in.',
      'The score is saved on the phone first, so nothing is lost without internet.',
      'Each match gets a six-character code. Anyone signed in can watch with it: Watch in the app, or Live on the website.',
      'When the match ends, a Full time screen shows both scores, who won and the top performer. Share scorecard sends the result with a link to watch it again.',
    ]),
    next: [option('Live cricket', 'p.live')],
  },

  // ── Owners ──
  {
    key: 'walk-in', reviewed: '2026-12-07', title: 'Add a walk-in booking', roles: OWNER,
    covers: ['server/src/modules/booking/booking.service.js', 'client/src/pages/owner/OwnerBookings/OwnerBookings.tsx', 'mobile/src/components/owner/OwnerMoments.tsx'],
    text: () => list([
      'For customers who book by phone or at the counter and pay at the venue.',
      'Go to Bookings, add a booking, pick the court, date and free slot, enter the customer\'s name and phone, and save.',
      'The slot is blocked for online players straight away and tagged Walk-in.',
      'The "Booked in" screen then shows the amount to collect. Tap Send receipt to share the booking details with the customer on WhatsApp or by message.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'bookings' },
  },
  {
    key: 'cancel-for-customer', reviewed: '2026-12-07', title: 'Cancel a booking for a customer', roles: OWNER,
    covers: ['server/src/modules/booking/booking.repo.js', 'client/src/pages/owner/OwnerBookings/OwnerBookings.tsx', 'mobile/src/components/owner/OwnerBookingsList.tsx'],
    text: () => list([
      'Open the booking from Bookings, cancel it and pick the reason: Rain, Maintenance, Venue closed or Other.',
      'The player sees the game as "Called off" with your reason, and a player who paid online gets a full refund automatically.',
      'In your list the booking is tagged Called off with the reason. Bookings players cancel themselves are tagged Cancelled by player.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'bookings' },
  },
  {
    key: 'gate-check-in', reviewed: '2026-12-07', title: 'Check players in at the gate', roles: OWNER,
    covers: ['server/src/modules/booking/check-in.repo.js', 'client/src/pages/owner/OwnerToday/OwnerToday.tsx', 'mobile/src/components/owner/OwnerToday.tsx', 'mobile/src/components/owner/PassScanner.tsx', 'mobile/src/components/owner/GateScanMoment.tsx', 'mobile/src/utils/gateScan.ts'],
    text: () => list([
      'Players show their entry pass: a QR code and a booking code.',
      'On Today, under Gate check-in: in the app tap "Scan entry pass" and point the camera at the QR, or type the booking code and tap Check in (the website takes the code).',
      'A full screen gives the answer: **Checked in** (green: let them in), **Already in** (amber: the pass was used earlier today, with the time), **Too early** (grey: check-in hasn\'t opened yet) or **Not valid** (red: do not let them in, with the reason: cancelled, not paid, game over, a pass for another venue, or a code that doesn\'t exist).',
      'Scanned the wrong pass? Tap **Undo check-in**. Want to let someone in before check-in opens? Tap **Allow early entry** on the Too early screen (on the day of the game only).',
      '**View booking** or **Find booking** opens Bookings searched for that code. Scan next goes straight back to the camera.',
      'Checked-in games are tagged Checked in on Today and Bookings, and the player\'s pass changes to "You\'re in".',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'today' },
  },
  {
    key: 'day-board', reviewed: '2026-12-07', title: 'The day board', roles: OWNER,
    covers: ['server/src/modules/booking/owner-overview.repo.js', 'mobile/src/components/owner/DayBoard.tsx', 'client/src/pages/owner/OwnerDayBoard/OwnerDayBoard.tsx'],
    text: () => list([
      'The day board shows every court of your venue side by side, with the day\'s times down the side: who booked each slot (online or walk-in), who has checked in, bookings awaiting payment, blocked slots and open ones.',
      'Open it from Today ("Day board"), or from the sidebar on the website. Pick a day from yesterday to almost two weeks ahead.',
      'Tap a game to see its entry code and check it in, or find it in Bookings. Tap an open slot to add a walk-in there or block it; tap a blocked slot to reopen it.',
      'A slot marked "In use" is booked on a linked court that shares the same ground.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'board' },
  },
  {
    key: 'block-day', reviewed: '2026-12-07', title: 'Block a day or holiday', roles: OWNER,
    covers: ['server/src/modules/turf/turf.service.js', 'client/src/pages/owner/OwnerTurfs/OwnerTurfs.tsx'],
    text: () => list([
      'In My venues, open Manage slots for the court (or court set) and block the day or the time range. A single slot can also be blocked from the day board.',
      'A time that already has an active booking can\'t be blocked: cancel those bookings first (players who paid online get a full refund), then block.',
      'To take a court out of booking for a while, pause it instead.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'venues' },
  },
  {
    key: 'add-slots', reviewed: '2026-12-07', title: 'Open more slots', roles: OWNER,
    covers: ['server/src/modules/turf/turf.service.js', 'mobile/src/components/owner/VenueLiveMoment.tsx'],
    text: (p) => list([
      'Players can only book slots you have opened.',
      'In My venues, open Manage slots: choose the dates, days of the week, opening and closing times and slot length, then generate.',
      'Generating again never duplicates slots.',
      'When a new venue first has slots players can book, a "You\'re live" screen shows once, with the booking link to share.',
      `Players can book up to ${days(p.bookingWindowDays)} ahead, so keep slots open at least that far.`,
    ]),
    card: { kind: 'OWNER_SECTION', section: 'venues' },
  },
  {
    key: 'prices', reviewed: '2026-12-04', title: 'Change prices', roles: OWNER,
    covers: ['server/src/modules/turf/turf.service.js'],
    text: () => list([
      'In My venues, edit the court: weekday price per hour, optional weekend price, and half-court prices where half-court booking is on.',
      'A court set has one price for all its courts.',
      'New prices apply to bookings made after the change.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'venues' },
  },
  {
    key: 'owner-court-sets', reviewed: '2026-12-04', title: 'Court sets', roles: OWNER,
    covers: ['server/src/modules/turf/turf.service.js', 'client/src/utils/courtSets.ts'],
    text: () => list([
      'A court set groups identical courts of one sport (for example tennis courts). Players book a time and get any free court.',
      'Create the set once with how many courts it has; generate slots and block days for the whole set or for single courts.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'venues' },
  },
  {
    key: 'create-offer', reviewed: '2026-12-07', title: 'Create an offer', roles: OWNER,
    covers: ['server/src/modules/offer/offer.service.js', 'server/src/modules/offer/offer.rules.js', 'mobile/src/components/owner/OwnerMoments.tsx'],
    text: (p) => [
      list([
        'On Offers, choose the kind, the venue, the discount (rupees or a percent) and any limits (minimum amount, sports, dates, number of uses).',
        'Offers start straight away (or on their start date). You can pause, edit or end them.',
        'After saving, tap Share offer to send it (with its code) to your players.',
        'Your offers are paid by your venue. TurfArena offers are paid by TurfArena, and you still earn your full price.',
      ]),
      '',
      '**What you can create right now:**',
      offerLimits(p),
    ].join('\n'),
    card: { kind: 'OWNER_SECTION', section: 'offers' },
  },
  {
    key: 'fee-payouts', reviewed: '2026-12-07', title: 'Platform fee and payouts', roles: OWNER,
    covers: ['server/src/core/config/platform-settings.js', 'server/src/modules/payment/payment.service.js'],
    text: (p) => list([
      `TurfArena's fee on online payments is ${p.platformFeePercent}%.`,
      'Payouts and statements are handled by the TurfArena team outside the app for now.',
    ]),
    card: { kind: 'OWNER_SECTION', section: 'today' },
  },

  // ── Admins ──
  {
    key: 'stuck-refund', reviewed: '2026-12-07', title: 'Settle or recheck a stuck refund', roles: ADMINS,
    covers: ['server/src/modules/admin/admin.service.js', 'server/src/modules/payment/refund.service.js'],
    text: () => list([
      'Refunds run through Razorpay and are retried automatically. Those it couldn\'t complete show under Payments, filter "refunds needing attention".',
      'A super admin can check it again with Razorpay, or mark it paid by hand (with a note) after paying the player another way.',
      'Both are written to the activity log.',
    ]),
    card: { kind: 'ADMIN_SECTION', section: 'payments' },
  },
  {
    key: 'owner-requests', reviewed: '2026-12-07', title: 'Approve a venue owner', roles: ['SUPER_ADMIN'],
    covers: ['server/src/modules/owner-onboarding/owner-onboarding.service.js'],
    text: () => list([
      'Owner requests lists applications from the "List your venue" form.',
      'Approving sends the owner an email with a one-time registration link; rejecting closes the request.',
      'When rejecting, write what to fix, one point per line: the applicant sees it as a list on their "Not this time" screen and can fix it and apply again.',
    ]),
    card: { kind: 'ADMIN_SECTION', section: 'requests' },
  },
  {
    key: 'accounts', reviewed: '2026-12-07', title: 'Suspend or help an account', roles: ADMINS,
    covers: ['server/src/modules/admin/admin.service.js'],
    text: () => list([
      'In People, a super admin can suspend or restore an account, change its role, send a password reset code (or a one-time temporary password), sign it out everywhere, or delete it.',
      'Devices signed out by a temporary password or "sign out everywhere" show a "Signed out by TurfArena" screen, so the person knows it came from support.',
      'Nobody can change their own account or another super admin\'s.',
    ]),
    card: { kind: 'ADMIN_SECTION', section: 'people' },
  },
  {
    key: 'change-rules', reviewed: '2026-12-07', title: 'Change refund steps or settings', roles: ADMINS,
    covers: ['server/src/core/config/platform-settings.js', 'server/src/modules/payment/refund-policy.js'],
    text: () => list([
      'Settings holds the booking window, cancel cutoff, free reschedules per booking, the oldest app version allowed, platform fee, refund steps and the assistant\'s limits. What owners may offer is set in Offers.',
      'Oldest app version allowed: phones on an older app must update before they can book or pay. Use it after a release that older apps can\'t work with. Leave it empty (off) otherwise.',
      'A super admin can change them; changes apply straight away and are written to the activity log. Each can go back to its default.',
    ]),
    card: { kind: 'ADMIN_SECTION', section: 'settings' },
  },
];

const topicsFor = (role) => HELP_TOPICS.filter((t) => t.roles.includes(role));

export const helpStep = defineStep({
  name: 'help',
  title: 'Help',
  roles: EVERYONE,
  params: z.object({ topic: z.string().max(40).optional() }),
  run: async ({ topic }, ctx) => {
    const topics = topicsFor(ctx.user.role);
    const chosen = topic ? topics.find((t) => t.key === topic) : null;
    if (!chosen) {
      const title = ctx.user.role === 'USER' ? 'What would you like to know?' : 'How do I…';
      return screen({ title: ctx.user.role === 'USER' ? 'Help' : 'How do I…', text: title, options: topics.map((t) => option(t.title, 'help', { topic: t.key })) });
    }
    const policies = await ctx.tools.call('get_policies', {}, ctx);
    const cards = chosen.card ? await cardsOf(buildCard, [chosen.card], ctx) : [];
    return screen({ text: `**${chosen.title}**\n\n${chosen.text(policies)}`, cards, options: (chosen.next || []).filter((o) => !o.step.startsWith('p.') || ctx.user.role === 'USER') });
  },
});
