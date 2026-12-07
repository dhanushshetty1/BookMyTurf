# TurfArena Mobile

The TurfArena app for iOS and Android, built with React Native and Expo (SDK 58). It covers the same features as the website in `client/` and talks to the same API in `server/`.

## Run it on your phone with Expo Go

1. Start the API (from the repo root): `cd server && npm run dev`. It listens on port 5000.
2. Install and start the app:
   ```bash
   cd mobile
   npm install
   npx expo start
   ```
3. Install **Expo Go** from the App Store or Play Store, then scan the QR code in the terminal (on iOS, use the Camera app).

Your phone and computer must be on the same Wi-Fi network. In development the app calls `http://<your-computer's-LAN-IP>:5000/api` automatically, using the host Expo reports, so no configuration is needed. If your network blocks device-to-device traffic, run `npx expo start --tunnel` and set `EXPO_PUBLIC_API_URL` to an API URL the phone can reach (see `.env.example`).

### iPhone notes

- Expo Go on iOS asks for **Local Network** access the first time. Allow it, or the app can't reach the dev server or your local API. If you denied it, turn it back on under Settings → Expo Go.
- `app.json` allows plain `http` only for local-network addresses (`NSAllowsLocalNetworking`). Deployed APIs must use `https`.

### Development build (for push notifications, crash reports and updates)

Expo Go can't receive push notifications and has no crash reporting or over-the-air updates. For those, install a development build once; after that you start the app with `npx expo start` as before and code changes still load instantly.

1. One-time setup (needs an Expo account): `npx eas-cli login`, then `npx eas-cli init` (writes the project id into `app.json`) and `npx eas-cli update:configure` (writes the update URL).
2. Build and install: `npx eas-cli build -p android --profile development` (or `-p ios`; iPhones need an Apple Developer account and `npx eas-cli device:create`). Install it from the link EAS gives you.
3. `npx expo start`, then open the TurfArena development build instead of Expo Go.

Push notifications also need store credentials in EAS: on Android an FCM V1 service account key (Expo dashboard → Credentials), on iOS answer yes to push notifications when EAS asks during the build (or run `npx eas-cli credentials`).

### Standalone iOS builds (later)

iOS apps can only be compiled on macOS, so builds run in Expo's cloud with EAS. Profiles are in `eas.json`:

| Profile | Command | Needs |
| --- | --- | --- |
| `development` | `npx eas-cli build --profile development` | Expo account (and an Apple Developer account for iPhones). A development build: see above. |
| `simulator` | `npx eas-cli build -p ios --profile simulator` | Expo account only. Runs in the iOS Simulator on a Mac. |
| `preview` | `npx eas-cli build -p ios --profile preview` | Apple Developer account. Install on registered iPhones from a link. |
| `production` | `npx eas-cli build -p ios --profile production`, then `npx eas-cli submit -p ios` | Apple Developer account and an App Store Connect app. |

`preview` and `production` use `https://api.turfarena.co.in/api`, and the bundle ID is `in.co.turfarena.app`. Change either in `eas.json` / `app.json` before your first build: the bundle ID can't be changed after you publish to the App Store.

## Configuration

Copy `.env.example` to `.env`. Only `EXPO_PUBLIC_*` variables reach the app.

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | API base URL, e.g. `https://api.example.com/api`. Unset in development means the LAN IP. |
| `EXPO_PUBLIC_IMAGE_BASE_URL` | Base URL for uploaded images. Defaults to the API URL without `/api`. |
| `EXPO_PUBLIC_RAZORPAY_KEY_ID` | Fallback Razorpay key, used only when the server's order response has none. |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry project DSN for crash reports. Unset (and always in development) means no reports. Set it in EAS for `preview` and `production`. |

### Crash reports (Sentry)

Crash reports are off until `EXPO_PUBLIC_SENTRY_DSN` is set. They carry no names, emails, IP addresses, screen recordings or performance traces (`src/lib/monitoring.ts`). To get readable stack traces, also set `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` as EAS environment variables (visibility "sensitive"): release builds then upload source maps on their own. Until they are set, `SENTRY_ALLOW_FAILURE` in `eas.json` lets builds finish without the upload. After publishing an over-the-air update, upload its source maps with `npx sentry-expo-upload-sourcemaps dist`.

### Over-the-air updates (EAS Update)

JavaScript-only fixes can ship without a store release: `npx eas-cli update --channel production --environment production --message "what changed"` (use `preview` for test builds). The app checks on launch and when it comes back to the front (at most every 30 minutes), downloads quietly, and starts the new version the next time it opens, never in the middle of a booking (`src/lib/appUpdates.ts`). `runtimeVersion` uses the `fingerprint` policy, so an update only reaches builds with the same native code; anything that adds a native module needs a new store build. For versions that must update from the store, use the super admin's "Oldest app version allowed" setting.

### Push notifications

The app saves the phone's push token for the signed-in account after sign-in and on launch, and removes it on sign-out (`src/lib/pushNotifications.ts`, `src/components/launch/PushNotifications.tsx`). The server sends them (see the root README, section 28). Players: Profile → Notifications. Owners: the "Hear about every new booking" card on Today, or the owner profile. On Android they use the "Booking updates" channel.

## What's included

| Website route | Mobile screen |
| --- | --- |
| Splash + onboarding | Shown on first launch (`src/components/launch/`) |
| `/` Home | **Home** tab: your next game on top (entry pass, Start match for cricket), search with suggestions and "near me", browse by sport (5 sports with venue counts), popular turfs |
| `/turfs` | **Turfs** tab: one card per venue with its courts (a court set is one row), sport chips with venue counts, search, sort by open today / nearest / lowest price; every figure is today's open slots |
| `/turfs/:id` | `turf/[id]`: the venue (photos, address and directions, hours, call, courts with today's prices, facilities), opened from the venue name on the booking screen |
| (booking) | `turf/[id]/book`, where every venue card opens: one screen to book: court switcher, full/half court, dates, Morning · Afternoon · Evening, times, multi-slot cart, Razorpay payment, booking confirmation |
| `/dashboard` | **Bookings** tab: next game card (entry pass, Start match, Reschedule · Cancel), then Upcoming · Past · Matches lists; tapping a booking opens its details (pass, map, Reschedule / Cancel) |
| (mobile only) | **Live cricket scoring**: `match/new` and `match/[id]`, see below |
| `/profile` | **Profile** tab: your details (edit name and phone), games played / upcoming / scored, change password, list your turf, log out, About TurfArena (features, how it works, FAQ), delete account |
| `/login`, `/register` | Login, and registration with email verification |
| `/owner/apply`, `/owner/register` | Owner application; owner invitation (paste the emailed link/token, or open `turfarena://owner-register?token=…`) |
| `/owner` | Owner console: turf and court editing with photo upload, court on/off, slot generation, blocking and holidays, offline bookings, bookings list |
| `/admin` | Admin console: overview, accounts, turfs, bookings, payments, owner requests |

Sessions are stored in the device keychain (`expo-secure-store`). Owners and admins are sent to their consoles after login, as on the website.

### Payments

Expo Go doesn't include the native Razorpay SDK, so checkout runs Razorpay's standard `checkout.js` inside a WebView (`src/components/booking/RazorpayCheckout.tsx`). The flow is the same as the website: create order → Razorpay → `/payments/verify`, with `/payments/cancel` when the user closes the checkout or the payment fails. UPI app links are handed to the OS. The server's mock-payment mode works unchanged.

### Tennis, pickleball and badminton court sets

Venues with many identical courts add them as a **court set** (owner console → Add court → Tennis, pickleball or badminton courts): all courts at once, priced together, with slots and holidays applied to every court or chosen ones. Players see the set as one choice and book **by time**: each time shows how many courts are free, "Book any free court" lets the server assign one, or a specific court can be chosen. Shared helpers: `src/utils/courtSets.ts` (the website has the same file).

### Live cricket scoring

Players can score their own match on a **confirmed cricket booking**, from 30 minutes before the slot until 30 minutes after it (a multi-slot booking is one match day; several matches can be played in it).

1. Home and Bookings feature one card per game that can be scored now (labelled *Playing now* or *Just played*, up to 30 minutes after it ends) plus the next game; each has **Start match** when it is in its scoring window (also in the booking's details sheet).
2. **Setup**: team names, players typed by name (plus an optional player for both sides), overs, overs per bowler, toss. **Toss in app** opens a full-screen animated coin toss (one team calls, the coin flips, the winner picks bat or bowl); the manual pickers stay for a real toss.
3. **Scoring**: score header, Score / Card / Overs / Feed tabs, and a keypad for runs, OUT, wide, no ball, byes, dropped catch, undo and swap strike. The app asks for the striker, non-striker and bowler when it needs them. It handles the innings break, the result, and a super over on a tie.
4. **Match moments**: after a big ball, a splash card plays over the score card for about 1.6 s: SIX, FOUR, OUT!, BOWLED, HAT-TRICK, NO BALL, a batter's 50 / 100 / 150+ and 50-run partnerships. One card per ball (hat-trick > bowled > wicket > batter milestone > six > four > partnership > no-ball); a milestone reached on the same ball rides along as a strip at the bottom. A strip under the score card stays up while a free hit or a hat-trick ball is next. Tap a card to close it; the next ball or Undo replaces it. With the phone's *Reduce motion* setting on, cards only fade. Logic: `src/features/match-scoring/moments.ts`; components: `components/moments/`; designs: `design/match-moments/`.
5. **Smooth scoring**: the score, wickets, overs, need / partnership, run rates and the batters' and bowler's figures roll like an odometer (up as they rise, down on Undo); the overs bar glides; a new ball pops into *This over*; batters keep their rows as the strike changes (the lime dot moves); the pinned strip, the keypad / player prompt and the tabs ease in. Shared pieces in `src/components/ui/`: `RollingText`, `FadeIn`, `ProgressTrack`, `useReduceMotion`. With *Reduce motion* on, values just change.

Matches are stored on the phone only (AsyncStorage, per account) and saved after every ball. Up to 30 matches are kept; when a new one starts, the oldest finished ones are removed first (a live match never is). Saved data carries a format version, and a damaged record shows "Match not found" instead of crashing. Setup checks the booking with the server (falling back to the Bookings tab's details when offline), and taps are guarded so a double tap never records a ball or picks a player twice. The rules come from the engine in `src/features/match-scoring/engine/` (see its README). The screen stays awake while a match is live.

## Project layout

```
src/
  app/          Expo Router screens (file = route)
    (tabs)/     Home, Turfs, Bookings, Profile
    turf/[id]   Venue page (index) and the booking screen (book)
    owner/      Owner console
    admin.tsx   Admin console
    match/      Live cricket scoring: setup (new) and scoring ([id])
  components/
    ui/         UI kit (index.tsx), Floodlight theme (dark + light), sport icons
    launch/     Splash and onboarding
    booking/    Booking details sheet, Razorpay checkout
    turf/       Turf card
    owner/      Owner console sheets
  features/
    match-scoring/   Cricket scoring: engine/, screens/, components/ (moments/ = splash cards), hooks/, storage
  lib/          Session storage, post-login routing
  services/     API client (axios; multipart uploads via fetch)
  store/        Redux auth slice with SecureStore persistence
  utils/        IST date/time formatting, pricing, image URLs
assets/         App icons, splash, logos (bundled)
design/         Design references, not bundled: launch-splash/, match-moments/ (open index.html), coin-toss/;
                each has a light/ twin for the light theme
```

## Light and dark theme

The app follows the phone's light/dark setting; players can pin Light or Dark in
**Profile › Appearance** (saved on the phone). `components/ui/theme.ts` holds both palettes:

- `colors`, `type`, `shadow` and `glow` are live: switching rewrites them in place.
- Build styles with `createStyles(() => ({...}))` and colour tables with `themed(() => ({...}))`,
  never `StyleSheet.create` or a module-level constant holding a colour, so they pick up
  the current theme.
- Call `useTheme()` (`components/ui/useTheme.ts`) in every component that paints with the
  theme so it redraws on a switch.
- Lime is a fill (`colors.primary`); lime used as text, icons or outlines is `colors.accent`
  (deep turf green in light, where lime text is unreadable).

The native launch screen and system UI follow the phone (`userInterfaceStyle: automatic`,
`expo-system-ui`), so a new development build is needed after this change.

## Fast booking

- **Instant screens.** The turf list and your bookings are kept on the phone
  (`src/lib/appData.ts`, built on the tested `src/lib/resource.ts`): Home, Turfs, Bookings and
  Profile show the last copy at once and refresh in the background. Touching a turf card starts
  loading that turf and its photo, so the page is usually ready when it opens. Photos are cached
  (`expo-image`); grey outlines (`Skeleton`) replace spinners on a first launch.
- **Venue cards open booking.** Every venue card goes straight to the booking screen
  (`turf/[id]/book`), which fits on one screen: the court at the top (tap to switch), full/half
  court, dates and the part of the day stay put while only the times scroll. The venue page
  (address, call, facilities, photos) opens from the venue name (ⓘ); choosing a court there
  returns to booking on that court. The time tabs open on the part of the day the player
  usually plays, when it has a free time. Booking opens on the court you came for,
  else the one you last booked there, else the only one, on its first open date
  (`src/utils/turfStart.ts`); otherwise it asks which court. Tap times to add them; the bottom
  bar shows the total (tap it to review or remove times) and one **Book** button pays for all.
- **Fresh times.** While the booking screen is open, in front and touched in the last 5
  minutes, it checks the shown day every ~30 s through `GET /turfs/:id/availability?date=` (a
  few KB, not the whole turf) and refreshes the turf when it comes back into view
  (`src/lib/liveAvailability.ts`). A picked time someone else took leaves the booking with a
  note. Days with nothing left show as **Full** in the date strip.
- **Game reminders.** Local notifications (`expo-notifications`, no push server): 2 hours
  before a game and "Play again at 7:00 PM?" 30 minutes after it, kept in step with the
  player's bookings (`src/lib/reminders.ts`, planned in the tested `src/utils/reminders.ts`).
  Permission is asked once, after the first booking's confirmation is closed.
- **Book again.** Home offers your usual venue, court and time; one tap opens the booking screen
  with that time picked on its next open day.
- **Sign in where you are.** Signed out, **Book** opens a phone sign-in sheet (OTP; in
  development the code is printed in the server console) and goes straight on to payment.
  Owners and admins log in with email.
- **Saved payment methods.** Checkout passes a Razorpay customer so it can offer saved methods;
  saved cards must be enabled on the Razorpay account by Razorpay support.
- **After booking.** The entry pass shows at once with Directions, **Calendar** (the phone's
  own add-event screen) and Invite.

`expo-image`, `expo-calendar` and `expo-system-ui` are native modules: make a new development
build after pulling these changes.

## Scripts

```bash
npx expo start      # dev server (Expo Go)
npx tsc --noEmit    # typecheck
npx expo lint       # lint
npx expo-doctor     # dependency/config checks
npm test            # cricket engine, scoring-flow, storage and 1,500-match fuzz tests (Node ≥ 22.18)
```

Note: `npm install` of new packages can fail with a `react-dom` peer conflict that comes from expo-router's web-only dependencies. Use `npx expo install <pkg>`, or add `--legacy-peer-deps` if that still fails.
