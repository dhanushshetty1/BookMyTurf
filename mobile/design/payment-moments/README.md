# Turf Arena – Payment moments (splash screens)

Everything designed in this project: 20 splash screens for payment and booking moments, each in dark and light mode, plus small-phone versions of six key screens.

Live design canvas (editable, real fonts): https://claude.ai/artifact/Nnhj34CAfXj4Whnkxku9Pu

## Used in the app

These moments are built in the app and on the website, with the app's own colours and fonts
(see `mobile/src/components/ui/theme.ts`), not the exact values below. Screens 21–28 are in
`../more-moments`.

| App moment | Design used | Code |
|---|---|---|
| Payment went through | 01 Success · Game on | `PaymentResult` |
| Payment failed | 04 Failed · No money taken | `PaymentResult` |
| Player closed the payment screen | 05 Cancelled by user · Paused | `PaymentResult` |
| Paid, but the hold ran out (auto refund) | 09 Failed · Money debited · Covered | `PaymentResult` |
| Couldn't confirm the payment (no internet) | 13 Connection lost · No signal | `PaymentResult` |
| Couldn't confirm the payment (other error) | 08 Pending · Hold tight | `PaymentResult` |
| Entry pass with QR, checked in at the gate | 03 Entry pass, 17 Checked in · You're in | `BookingDetailsSheet` / `BookingDetailsModal`, `CheckedInMoment` |
| Venue called the game off | 12 Venue cancelled · Called off | `CalledOffMoment` |
| Player cancelled with a refund | 11 Refund (now 21 and 22 in `../more-moments`) | `CancelledMoment`, `RefundMoment` |
| Booking rescheduled for free | 14 Reschedule · Moved | `RescheduleSheet` / `RescheduleModal`, `MovedMoment` |

Not built, on purpose: part payment, split payment, wallet (RBI prepaid rules), waitlist, monthly
pass, rate & rebook (needs ratings first), and the slot-hold timer / UPI expired screens (the hold is
released as soon as a payment is cancelled or fails, so a countdown would be wrong).

## What's in this folder

| Folder | Contents |
|---|---|
| `dark` | 20 screens, 390×844 |
| `light` | The same 20 screens in light mode, 390×844 |
| `small-phones` | 6 key screens at 360×640, in `Dark` and `Light` |
| `Overview - *.png` | One sheet per set, all screens side by side |
| `source` | The canvas files (`.dc.html` + `canvas.json`). They open in the Claude design canvas, not as standalone web pages. |

### About the images
- Exported at design size (1×). For 2× or 3× app-store-quality images, export from the live canvas.
- The headline font (Barlow Condensed) couldn't be loaded where these images were made, so a close condensed stand-in (Liberation Sans Narrow) was used for headlines, button labels and big numbers. Layout, colours and spacing are exact. The live canvas shows the real font.
- Names, prices, times, IDs and refund timelines are sample values. Replace them with your real data and policies.

## Screens

| # | Screen | Shows when | Status colour |
|---|---|---|---|
| 01 | Success · Game on | Payment succeeded, booking confirmed | Volt |
| 02 | Advance paid · Secured | Part-payment made, balance due at venue | Volt |
| 03 | Entry pass | Pass with QR code for the gate | Volt |
| 04 | Failed · No money taken | Bank declined, nothing charged, slot still held | Red |
| 05 | Cancelled by user · Paused | User left the payment screen | Grey |
| 06 | Slot hold expired · Time's up | Hold timer ran out, slot released | Amber |
| 07 | UPI request expired · Missed it | UPI collect request timed out before approval | Amber |
| 08 | Pending · Hold tight | Bank still confirming | Amber |
| 09 | Failed · Money debited · Covered | Booking failed but money was taken, auto-refund | Orange |
| 10 | Paid · Slot taken · Snatched | Paid, but another booking won the slot | Red |
| 11 | Refund processed · Refunded | Refund credited, with fee breakdown and UTR | Cyan |
| 12 | Cancelled by venue · Called off | Rain or maintenance, free reschedule or refund | Orange |
| 13 | Connection lost · No signal | Network dropped mid-payment | Grey |
| 14 | Reschedule confirmed · Moved | Old slot → new slot | Volt |
| 15 | Waitlist · You're up | A waitlisted slot opened, claim timer | Volt |
| 16 | Split payment · Squad up | Waiting on squad members to pay their share | Amber |
| 17 | Checked in · You're in | Entry pass scanned at the gate | Volt |
| 18 | Wallet top-up · Loaded | Credits added to wallet | Cyan |
| 19 | Monthly pass · Unlocked | Membership activated | Volt |
| 20 | Full time | Post-match rating and rebook | Volt |

Small-phone versions: 01, 03, 04, 07, 09, 16.

## Status colours

| Meaning | Fill (badges, both modes) | Text and lines in light mode |
|---|---|---|
| Confirmed, success | `#C6FF1A` Volt | `#3D6B00` |
| Failed, slot lost | `#FF3D2E` Red | `#C8231A` |
| Waiting, expiring | `#FFB21A` Amber | `#9A5B00` |
| Money debited, venue issue | `#FF8A1F` Orange | `#B24A00` |
| Refunds, wallet credit | `#38E1FF` Cyan | `#00708A` |
| User cancelled, offline | `#E6E9DF` Grey | `#3F443A` |

Text on any bright fill is always `#0A0B09`. In dark mode, text uses the fill colour directly.

## Theme tokens

| Token | Dark | Light | Used for |
|---|---|---|---|
| Background | `#0A0B09` | `#F5F6F1` | Screen |
| Surface | `#12150E` | `#FFFFFF` | Cards, close button, chips |
| Surface 2 | `#1A1E14` | `#E8EAE2` | Secondary buttons |
| Line | `#23281C` | `#DEE1D6` | Card borders, dividers |
| Line 2 | `#2C3224` | `#D3D7CA` | Dashed dividers, chip borders |
| Text | `#F4F6EF` | `#0E100C` | Headlines, values |
| Body | `#B4BAAB` | `#4A5043` | Paragraphs |
| Muted | `#9CA393` | `#5C6256` | Secondary lines |
| Label | `#8A9182` | `#6A7062` | Small uppercase labels |
| Track | `#2A2E24` | `#E1E4D9` | Empty part of progress bars |
| Main button | Status or volt fill, black text | `#0E100C`, white text | Primary action |

All text pairs meet WCAG AA contrast (4.5:1) in both modes.

## Type

- **Headlines:** Barlow Condensed Black Italic (900), uppercase, line-height 0.86. 64–80px on standard screens, 78% of that on small phones.
- **Buttons, big numbers, wordmark:** Barlow Condensed ExtraBold (800). Main button labels are italic, uppercase, 21px, letter-spacing 0.06em.
- **Body and UI:** Inter 400–700. Body 15px / 1.45, labels 11px uppercase with 0.1em letter-spacing.

## Layout

- Screen padding 20px. Header 64px (56px on small phones).
- Status badge: 80px skewed square (−10°), 6px gap ring plus a thin outer ring. 56px on small phones.
- Cards: 14px radius, 1px border, 16–18px padding. Ticket cards have notches and a dashed tear line.
- Main button 56px tall, secondary buttons 48px, both with 14px / 10px slanted ends. All touch targets ≥ 44px.
- Buttons stay pinned to the bottom. On small phones the middle scrolls and a hairline separates the button area.
- QR codes always sit on a white panel in both modes, so gate scanners can read them.

## Not designed yet

Charged twice · Refund failed · Price changed before payment · Pass renewal failed · Not enough wallet balance · App update or maintenance.
