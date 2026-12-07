# TurfArena - End-to-End Project Notes

## Platform administrator setup

Public sign-up creates player (`USER`) accounts only. New player accounts must verify their email with a six-digit, single-use code before login. Prospective owners can submit an application at `/owner/apply`; a super administrator reviews it in `/admin` → **Owner requests** and sends a single-use owner registration link. The invitation expires after 48 hours. Configure `RESEND_API_KEY`, a verified `RESEND_FROM_EMAIL`, `EMAIL_OTP_SECRET`, and `CLIENT_URL` in backend secrets. Apply all migrations before enabling signup or notifications. Phone numbers are collected for contact, but are not verified by SMS. Existing active player accounts can be converted to owners through the approved invitation; other existing roles are not converted.

To provision the first super administrator, first deploy the database migrations, set `BOOTSTRAP_SUPER_ADMIN_EMAIL` and a unique `BOOTSTRAP_SUPER_ADMIN_PASSWORD` (12+ characters) as server secrets, then from `server/` run `npm run admin:bootstrap`. The command creates the account if it does not exist or promotes the matching account, then refuses to run after a super administrator exists. Remove the bootstrap password from the runtime environment after provisioning. Sign in to start a session with the new role.

`SUPER_ADMIN` can review platform accounts, turfs, bookings, payments and refunds, create staff administrator accounts, and deactivate or reactivate owner/admin accounts. `ADMIN` can review the dashboard and cancel bookings through the existing capacity and refund workflow. The dashboard server-paginates searchable records. Deactivation blocks login and authenticated API requests immediately. Account data excludes password hashes and payment signatures.

TurfArena is a full-stack sports turf booking application. It lets players discover available turfs, compare courts, select slots, pay online through Razorpay, and manage their bookings. It also gives turf owners a dashboard to register a facility, manage courts, generate time slots, block holidays, review bookings, and create offline bookings.

This document is written as both a project README and interview/resume preparation notes.

## 1. Project Summary

TurfArena solves the problem of manual turf discovery and slot reservation. Instead of calling a venue to check availability, a player can see courts, prices, available slots, and complete payment online. Owners can manage the operational side of the turf from one place.

Core features:

- Player registration and login.
- Super-admin reviewed owner applications and one-time email registration links.
- Role-based routing for players and turf owners.
- Turf listing with images, location, facilities, and sports.
- Court-level pricing with weekday/weekend rates.
- Full-court and half-court booking support.
- Slot generation for multiple dates and days of the week.
- Slot blocking and holiday mode for owners.
- Online payment order creation and verification using Razorpay.
- Offline booking entry for walk-in customers.
- Booking dashboard for players and owners.
- PostgreSQL database managed through Prisma ORM.
- Image uploads through Multer and static image serving from the backend.
- Docker Compose setup for local PostgreSQL.
- AWS deployment guide for production planning.

Suggested resume one-liner:

> Built TurfArena, a full-stack turf booking platform using React, TypeScript, Express, Prisma, PostgreSQL, JWT authentication, and Razorpay payments, supporting role-based player/owner workflows, slot management, half-court booking, and offline booking operations.

## 2. Tech Stack

Frontend:

- React 19
- TypeScript
- Vite
- React Router
- Redux Toolkit
- Axios
- Framer Motion
- Lucide React icons
- CSS Modules and global CSS

Backend:

- Node.js
- Express.js
- Prisma ORM
- PostgreSQL
- JWT authentication
- bcryptjs password hashing
- Zod request validation
- Multer image uploads
- Razorpay order and payment verification

Infrastructure and tooling:

- Docker Compose for local PostgreSQL
- AWS deployment guide covering EC2, RDS, S3, CloudFront, Route 53, ACM, ALB, IAM, and security groups

## 3. High-Level Architecture

```text
Browser
  |
  | React + Vite frontend
  | Axios API calls
  v
Express API server
  |
  | Prisma Client
  v
PostgreSQL database

Express also serves uploaded turf images from /uploads.
Razorpay is used for online payment order creation and verification.
```

Runtime request flow:

1. User interacts with React pages.
2. Frontend service layer sends requests through a shared Axios client.
3. Axios attaches the JWT token from localStorage when available.
4. Express routes receive requests under `/api`.
5. Middleware handles authentication, authorization, validation, uploads, and errors.
6. Controllers call service functions.
7. Services contain business rules.
8. Repositories perform Prisma database operations.
9. Responses return to the frontend and update UI state.

## 4. Root File Structure

```text
BookMyTurf/
  README.md
  AWS_DEPLOYMENT_GUIDE.md
  docker-compose.yml
  package.json
  package-lock.json
  .env
  .gitignore
  booking-flow-court-cards.png

  client/
    package.json
    vite.config.ts
    tsconfig.json
    index.html
    public/
    src/
      App.tsx
      main.tsx
      config/
      context/
      store/
      services/
      features/
      pages/
      components/
      styles/
      utils/

  mobile/
    package.json
    app.json
    src/
      app/          Expo Router screens
      components/
      services/
      store/
      utils/

  server/
    package.json
    src/
      app.js
      server.js
      core/
      modules/
    prisma/
      schema.prisma
      migrations/
    uploads/
```

Important root files:

- `docker-compose.yml`: starts local PostgreSQL on host port `5433`.
- `AWS_DEPLOYMENT_GUIDE.md`: detailed production deployment plan.
- `client/`: complete React frontend.
- `mobile/`: React Native (Expo) app for iOS and Android with the same features as `client/`. See `mobile/README.md` to run it in Expo Go.
- `server/`: complete Express backend.
- `server/prisma/schema.prisma`: database schema and relationships.
- `server/uploads/`: uploaded turf/court images stored locally during development.

## 5. Frontend Structure

```text
client/src/
  main.tsx
  App.tsx

  config/
    index.ts

  store/
    index.ts

  features/
    auth/authSlice.ts
    turf/turfSlice.ts

  services/
    api.ts
    authService.ts
    turfService.ts
    bookingService.ts
    paymentService.ts

  pages/
    Home/
    Turfs/
    TurfDetails/
    Login/
    Register/
    Dashboard/
    BookingSuccess/
    About/
    owner/
      OwnerTurfs/
      OwnerBookings/
      components/
        TurfModal/
        CourtModal/
        ManageSlotsModal/
        OfflineBookingModal/

  components/
    layout/Navbar/
    common/
    booking/
    hero/
    onboarding/

  styles/
    global.css
    variables.css
    typography.css
    onboarding.css

  utils/
    formatDate.ts
    formatTime.ts
```

### 5.1 Frontend Entry Point

`client/src/main.tsx` mounts the React application.

It wraps the app with:

- `React.StrictMode`
- Redux `Provider`
- Global CSS import

The Redux store is configured in `client/src/store/index.ts`.

### 5.2 App Routing

`client/src/App.tsx` controls the main application flow.

It has three initial phases:

- `splash`: shows a loading screen.
- `onboarding`: shown once unless localStorage contains `turfarena:onboarding-complete`. Existing users with the former `bookmyturf:onboarding-complete` key keep their completed state.
- `app`: renders the main router.

Routes:

```text
/                  Home page
/login             Login page
/register          Register page
/turfs             Turf/court marketplace
/turfs/:id         Turf details and booking page
/about             About page
/booking-success   Booking confirmation page
/dashboard         Player dashboard
/owner             Owner dashboard
```

Owner users are redirected to `/owner` after login/register. Player users go to the normal booking experience.

### 5.3 Config Layer

`client/src/config/index.ts` centralizes frontend environment values.

Important config values:

- `VITE_API_URL`: backend API URL. Defaults to `http://localhost:5000/api`.
- `VITE_IMAGE_BASE_URL`: image server base URL. If omitted, it is derived from the API URL.
- `VITE_RAZORPAY_KEY_ID`: Razorpay public key for checkout.

### 5.4 API Service Layer

`client/src/services/api.ts` creates a shared Axios instance.

Responsibilities:

- Uses `CONFIG.API_BASE_URL`.
- Sets JSON headers by default.
- Reads `token` from localStorage.
- Adds `Authorization: Bearer <token>` to authenticated requests.
- Provides a central place for future global error handling.

Feature services:

- `authService.ts`: register, login, profile, logout.
- `turfService.ts`: turf, court, and slot management.
- `bookingService.ts`: player bookings, owner bookings, offline booking, status updates.
- `paymentService.ts`: Razorpay order creation, payment verification, payment cancellation.

### 5.5 Redux State

`authSlice.ts`:

- Stores the logged-in user in Redux.
- Persists user details in localStorage.
- Tracks `isAuthenticated`.
- Provides `loginSuccess` and `logout`.

`turfSlice.ts`:

- Stores turf list state.
- Tracks loading state.
- Currently lightweight and mostly prepared for future expansion.

## 6. Frontend Page-by-Page Notes

### 6.1 Home Page

File: `client/src/pages/Home/Home.tsx`

Purpose:

- Landing screen for players.
- Shows hero section and featured turf cards.
- Fetches all turfs from the backend.
- Allows quick search by turf name or location.
- Redirects owners to the owner dashboard.

Important behavior:

- Calls `turfService.getAllTurfs()`.
- Uses local state for search and loading.
- Displays only the first six filtered turfs as featured turfs.
- Uses `IMAGE_BASE_URL` to display uploaded images.
- Shows a custom hero scene through `HeroTurfScene`.

### 6.2 Turfs Page

File: `client/src/pages/Turfs/Turfs.tsx`

Purpose:

- Marketplace view for all available courts.
- Converts turf data into court-level rows.
- Lets users filter by sport and search text.

Important behavior:

- Fetches all turfs.
- Builds `courtRows` by flattening each turf's courts.
- Filters by sport: All, Cricket, Football, Tennis, Pickleball, Badminton.
- Displays court price, location, and available slots.
- The Book button navigates to `/turfs/:id?courtId=<courtId>`.

Why it matters:

- The page shows a user-friendly marketplace instead of forcing users to open every turf first.
- It separates turf identity from court inventory, which is important because one turf can have many courts.

### 6.3 Turf Details and Booking Page

File: `client/src/pages/TurfDetails/TurfDetails.tsx`

Purpose:

- Shows venue details.
- Lets the player choose court, date, slot, and booking type.
- Starts Razorpay checkout.
- Verifies payment after success.

Important behavior:

- Reads turf ID from URL params.
- Reads optional `courtId` from query params.
- Fetches turf details through `turfService.getTurfById(id)`.
- Filters active courts.
- If only one active court exists, it auto-selects it.
- If multiple active courts exist, user chooses a court first.
- Groups slots by date.
- Splits slots into morning, afternoon, and evening groups.
- Supports half-court booking when enabled by the owner.
- Allows booking a `PARTIALLY_BOOKED` slot only when half-court booking is selected.

Booking flow from this page:

1. User selects a court.
2. User selects date and slot.
3. User selects full court or half court when available.
4. User clicks Pay and Book Now.
5. If not logged in, user is redirected to login.
6. Razorpay checkout script is loaded.
7. Frontend calls `/api/payments/create-order`.
8. Backend creates a pending booking and Razorpay order.
9. Razorpay checkout opens.
10. On success, frontend calls `/api/payments/verify`.
11. Backend verifies signature and confirms booking.
12. Frontend shows booking success details.
13. Turf details are refreshed so slot availability updates.

### 6.4 Login Page

File: `client/src/pages/Login/Login.tsx`

Purpose:

- Authenticates existing users.
- Stores returned user data in Redux and localStorage.

Flow:

1. User enters email and password.
2. `authService.login()` posts to `/api/auth/login`.
3. Backend validates credentials and returns JWT token.
4. Frontend dispatches `loginSuccess`.
5. Owners go to `/owner`; players go to `/`.

### 6.5 Register Page

File: `client/src/pages/Register/Register.tsx`

Purpose:

- Creates new player or owner accounts.

Flow:

1. User enters name, email, phone, password.
2. User selects Player or Turf owner.
3. `authService.register()` posts to `/api/auth/register`.
4. Backend hashes password and creates the user.
5. Frontend logs the user in immediately.
6. Owner users are sent to `/owner`; players go to `/`.

### 6.6 Player Dashboard

File: `client/src/pages/Dashboard/Dashboard.tsx`

Purpose:

- Shows player bookings.
- Allows cancellation.
- Allows reschedule flow by cancelling and redirecting to choose a new slot.
- Opens booking details modal.

Important behavior:

- Redirects unauthenticated users to login.
- Redirects owners to `/owner`.
- Fetches bookings from `/api/bookings/mybookings`.
- Cancel and reschedule use `POST /api/bookings/:id/cancel`, which cancels the player's own booking (all its slots) with a full refund until the game starts (or `PLAYER_CANCEL_CUTOFF_MINUTES` before it).
- Displays booking date, time, court type, full/half booking, and status.

### 6.7 Booking Success Page

File: `client/src/pages/BookingSuccess/BookingSuccess.tsx`

Purpose:

- Displays a confirmation ticket after successful booking.
- Shows booking code, venue, court, date, time, location, and amount.
- Allows sharing booking information.
- Links to dashboard.

Note:

- Current booking success details are also shown through `BookingDetailsModal` in the booking flow.

### 6.8 Owner Dashboard

File: `client/src/pages/owner/OwnerTurfs/OwnerTurfs.tsx`

Purpose:

- Main owner control panel.
- Lets an owner manage facility details, courts, slot schedules, booking records, and offline bookings.

Important behavior:

- Fetches owner turfs with `turfService.getMyTurfs()`.
- Current backend rule allows only one turf facility per owner.
- Shows courts as cards.
- Lets owner toggle court active/inactive status.
- Opens modals for turf editing, court editing, slot management, and offline booking.

Owner dashboard views:

- `TURFS`: manage facility and courts.
- `BOOKINGS`: finance and operations booking list.

### 6.9 Owner Bookings

File: `client/src/pages/owner/OwnerBookings/OwnerBookings.tsx`

Purpose:

- Operational booking management for owners.
- Shows online and offline bookings.
- Supports filtering by status, date, and customer name.

Important behavior:

- Fetches `/api/bookings/owner`.
- Masks customer phone numbers until owner reveals them.
- Shows booking code, booking type, customer, court, date, time, and amount.
- Allows owners to confirm pending bookings or cancel existing bookings.

### 6.10 Turf Modal

File: `client/src/pages/owner/components/TurfModal/TurfModal.tsx`

Purpose:

- Create or edit a turf facility.
- Add basic court entries while registering/editing the turf.
- Upload and manage turf images.
- Pick a cover image.
- Parse Google Maps links for address and coordinates when possible.

Important behavior:

- Uses `FormData` for multipart image uploads.
- Sends turf-level data first.
- Then syncs court records by creating, updating, or deleting courts.
- Supports facilities as selectable chips.
- Requires at least one court.

### 6.11 Court Modal

File: `client/src/pages/owner/components/CourtModal/CourtModal.tsx`

Purpose:

- Create or edit a court independently from the turf modal.

Important behavior:

- Supports court name, type, standard price, weekend price, images, and half-court prices.
- Uses `FormData` for images.
- Allows court type `CRICKET_FOOTBALL`, which the backend expands into linked cricket and football courts.

### 6.12 Manage Slots Modal

File: `client/src/pages/owner/components/ManageSlotsModal/ManageSlotsModal.tsx`

Purpose:

- Lets owners view existing slots.
- Generate slots in bulk.
- Block/unblock individual slots.
- Mark full days as holidays.

Important behavior:

- Fetches the selected court by calling `/turfs/my-turfs` and finding the court locally.
- Bulk slot generation uses start date, end date, selected weekdays, start time, end time, and duration.
- Preview shows generated time blocks before submission.
- Slot status toggling asks for confirmation.
- Booked and partially booked slots are protected from manual toggling in the UI.

### 6.13 Offline Booking Modal

File: `client/src/pages/owner/components/OfflineBookingModal/OfflineBookingModal.tsx`

Purpose:

- Lets owners create a booking for walk-in or phone customers.

Important behavior:

- Owner selects court, date, slot, booking type, guest name, guest phone, and amount collected.
- It filters available slots by selected date.
- Half-court offline booking is available only when the court supports half-court booking.
- Calls `/api/bookings/offline`.

## 7. Backend Structure

```text
server/src/
  server.js
  app.js

  core/
    config/
      db.js
    middlewares/
      auth.middleware.js
      error.middleware.js
      upload.middleware.js
      validation.middleware.js
    utils/
      helpers.js

  modules/
    auth/
      auth.routes.js
      auth.controller.js
      auth.service.js
      auth.validation.js
      user.repo.js

    turf/
      turf.routes.js
      turf.controller.js
      turf.service.js
      turf.validation.js
      turf.repo.js

    booking/
      booking.routes.js
      booking.controller.js
      booking.service.js
      booking.validation.js
      booking.repo.js

    payment/
      payment.routes.js
      payment.controller.js
      payment.service.js
      payment.validation.js
      payment.repo.js

    system/
      system.routes.js
```

Backend pattern:

```text
Route -> Middleware -> Controller -> Service -> Repository -> Prisma -> PostgreSQL
```

Why this structure is good:

- Routes stay focused on URL definitions.
- Controllers translate HTTP requests/responses.
- Services contain business rules.
- Repositories isolate database queries.
- Validation schemas are separate and reusable.
- Middleware handles cross-cutting concerns like auth, validation, uploads, and errors.

## 8. Backend Entry Points

### 8.1 `server/src/server.js`

Responsibilities:

- Loads environment variables.
- Reads `PORT`.
- Connects Prisma to the database.
- Starts Express server.
- Exits the process if database connection fails.

### 8.2 `server/src/app.js`

Responsibilities:

- Creates Express app.
- Configures CORS.
- Enables JSON body parsing.
- Mounts API routes.
- Serves uploaded images from `/uploads`.
- Exposes `/health`.
- Registers global error handler.

Mounted routes:

```text
/api/auth       Authentication
/api/turfs      Turf, court, slot management
/api/bookings   Booking management
/api/payments   Razorpay payment flow
/api/system     Utility/system routes
/uploads        Static uploaded images
/health         Health check
```

## 9. Core Backend Middleware

### 9.1 Database Client

File: `server/src/core/config/db.js`

Creates and exports a single `PrismaClient`.

### 9.2 Authentication Middleware

File: `server/src/core/middlewares/auth.middleware.js`

`protect`:

- Reads Bearer token from the `Authorization` header.
- Verifies JWT using `JWT_SECRET`.
- Loads the user from database.
- Adds `{ id, role }` to `req.user`.

`authorizeOwnerOrAdmin`:

- Allows only `OWNER` or `ADMIN`.
- Returns 403 for regular users.

### 9.3 Validation Middleware

File: `server/src/core/middlewares/validation.middleware.js`

Uses Zod schemas to validate:

- `req.body`
- `req.query`
- `req.params`

If validation passes, parsed values are written back to the request.

If validation fails, the API returns:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": []
}
```

### 9.4 Upload Middleware

File: `server/src/core/middlewares/upload.middleware.js`

Uses Multer disk storage.

Behavior:

- Saves files to `uploads/`.
- Generates names like `turf-<timestamp>.<extension>`.
- Accepts only image MIME types.
- Limits file size to 10 MB.

### 9.5 Error Middleware

File: `server/src/core/middlewares/error.middleware.js`

Handles:

- General errors.
- Prisma duplicate errors.
- Prisma validation errors.
- Multer file upload errors.

In production, stack traces are hidden.

## 10. Database Schema

File: `server/prisma/schema.prisma`

Database provider:

- PostgreSQL

Main models:

- `User`
- `Turf`
- `Court`
- `Slot`
- `Booking`
- `Payment`

### 10.1 User

Represents players, owners, and admins.

Important fields:

- `id`
- `name`
- `email`
- `passwordHash`
- `role`
- `phone`
- `bookings`
- `turfs`

Relationships:

- One user can create many bookings.
- One owner can own many turfs in the schema, but service logic currently allows only one turf per owner.

### 10.2 Turf

Represents a sports facility.

Important fields:

- `ownerId`
- `name`
- `location`
- `openingTime`
- `closingTime`
- `contactNumber`
- `address`
- `facilities`
- `googleMapsUrl`
- `latitude`
- `longitude`
- `images`
- `status`

Relationships:

- Belongs to one owner.
- Has many courts.
- Has many bookings.

### 10.3 Court

Represents a playable area inside a turf.

Important fields:

- `turfId`
- `sharedCourtGroupId`
- `name`
- `type`
- `pricePerHour`
- `weekendPricePerHour`
- `allowHalfCourtBooking`
- `halfCourtPricePerHour`
- `halfCourtWeekendPricePerHour`
- `images`
- `status`

Court types:

- `TENNIS`
- `CRICKET`
- `FOOTBALL`
- `PICKLEBALL`
- `BADMINTON`

Important concept:

- `sharedCourtGroupId` links courts that physically share the same ground, such as cricket and football versions of the same field.

### 10.4 Slot

Represents a time interval for one court.

Important fields:

- `courtId`
- `startTimeUTC`
- `endTimeUTC`
- `status`
- `price`
- `blockReason`

Slot statuses:

- `AVAILABLE`
- `PARTIALLY_BOOKED`
- `BOOKED`
- `BLOCKED`

Constraints:

- Unique combination of `courtId` and `startTimeUTC`.
- Indexed by court and start time.

### 10.5 Booking

Represents a player or offline reservation.

Important fields:

- `bookingCode`
- `userId`
- `turfId`
- `courtId`
- `slotId`
- `paymentStatus`
- `bookingStatus`
- `totalAmount`
- `bookingType`
- `courtUnits`
- `paymentTxId`
- `isOffline`
- `guestName`
- `guestPhone`

Booking types:

- `FULL`: consumes 2 court units.
- `HALF`: consumes 1 court unit.

Booking statuses:

- `PENDING`
- `CONFIRMED`
- `CANCELLED`

Payment statuses:

- `PENDING`
- `SUCCESS`
- `FAILED`

### 10.6 Payment

Represents a Razorpay order/payment record.

Important fields:

- `bookingId`
- `razorpayOrderId`
- `razorpayPaymentId`
- `razorpaySignature`
- `amount`
- `currency`
- `platformFee`
- `ownerShare`
- `status`
- `failureReason`

Why this is useful:

- Keeps financial information separate from booking information.
- Supports platform commission calculations.
- Makes payment reconciliation easier.

## 11. Backend Modules

### 11.1 Auth Module

Files:

- `server/src/modules/auth/auth.routes.js`
- `server/src/modules/auth/auth.controller.js`
- `server/src/modules/auth/auth.service.js`
- `server/src/modules/auth/auth.validation.js`
- `server/src/modules/auth/user.repo.js`

Endpoints:

```text
POST /api/auth/register
POST /api/auth/login
GET  /api/auth/profile
PATCH /api/auth/profile
POST /api/auth/change-password
DELETE /api/auth/account
```

Register flow:

1. Request is validated by Zod.
2. Service checks whether email already exists.
3. Password is salted and hashed with bcrypt.
4. User is created in PostgreSQL.
5. JWT token is generated.
6. Response returns user details and token.

Login flow:

1. User submits email and password.
2. Service finds user by email.
3. bcrypt compares password with stored hash.
4. JWT token is returned on success.

JWT payload:

```json
{
  "id": "user-id",
  "role": "USER or OWNER or ADMIN"
}
```

### 11.2 Turf Module

Files:

- `server/src/modules/turf/turf.routes.js`
- `server/src/modules/turf/turf.controller.js`
- `server/src/modules/turf/turf.service.js`
- `server/src/modules/turf/turf.validation.js`
- `server/src/modules/turf/turf.repo.js`

Endpoints:

```text
GET    /api/turfs
GET    /api/turfs/my-turfs
GET    /api/turfs/:id
POST   /api/turfs
PUT    /api/turfs/:id
POST   /api/turfs/:id/courts
PUT    /api/turfs/courts/:courtId
DELETE /api/turfs/courts/:courtId
POST   /api/turfs/courts/:id/slots
POST   /api/turfs/courts/:id/slots/bulk
PATCH  /api/turfs/slots/:slotId
POST   /api/turfs/courts/:id/holiday
POST   /api/turfs/courts/:id/slots/bulk-block
POST   /api/turfs/:id/court-sets
PUT    /api/turfs/court-sets/:setId
DELETE /api/turfs/court-sets/:setId
POST   /api/turfs/court-sets/:setId/courts
POST   /api/turfs/court-sets/:setId/slots/bulk
POST   /api/turfs/court-sets/:setId/holiday
POST   /api/turfs/court-sets/:setId/slots/bulk-block
```

**Court sets (tennis / pickleball / badminton).** A venue with many identical courts creates them as one *court set*: N courts named Court 1…N, priced together (pricing and sport are edited on the set; each court keeps its own name and on/off status). Slots, holidays and time blocks can be applied to every court of the set or to chosen courts (`courtIds`). Each court is still a normal `Court` with its own slots, so bookings, capacity and refunds work per court. Players book by time: an order item `{ courtSetId, startTimeUTC }` means "any free court", and the server picks one inside the same locked transaction that prevents double booking (keeping a player on the same court for back-to-back hours when it can). Specific courts can still be booked with `{ courtId, slotId }`.

Key business rules:

- Only owners/admins can create or update turfs.
- An owner can currently create only one turf facility.
- Owners can update only their own turf.
- Owners can manage only courts and slots belonging to their own turf.
- A court can be expanded into linked cricket and football courts using a shared court group.
- Linked courts share slot availability changes.
- Slot generation converts local IST date/time into UTC before storing.

Important turf service logic:

- `addTurf`: checks owner limit.
- `updateOwnedTurf`: enforces ownership.
- `addCourt`: handles normal courts and `CRICKET_FOOTBALL` shared courts.
- `updateCourt`: syncs shared court pricing/images/status across linked courts.
- `deleteCourt`: deletes all linked courts if court is part of a shared group.
- `generateBulkSlots`: creates slots across date ranges, weekdays, and durations.
- `blockDate`: marks all slots on a date as blocked.
- `blockTimeRange`: blocks slots in a specific time range.

### 11.3 Booking Module

Files:

- `server/src/modules/booking/booking.routes.js`
- `server/src/modules/booking/booking.controller.js`
- `server/src/modules/booking/booking.service.js`
- `server/src/modules/booking/booking.validation.js`
- `server/src/modules/booking/booking.repo.js`

Endpoints:

```text
POST  /api/bookings
GET   /api/bookings/mybookings
POST  /api/bookings/:id/cancel
GET   /api/bookings/owner
PATCH /api/bookings/:id/status
POST  /api/bookings/offline
```

Important note:

- `POST /api/bookings` now returns HTTP 410 because online bookings must go through the payment flow.
- The actual online booking starts from `/api/payments/create-order`.

Key business rules:

- Bookings use database transactions.
- Slot rows are locked with `FOR UPDATE` to prevent double booking.
- Past slots cannot be booked.
- Blocked slots cannot be booked.
- Full-court booking consumes 2 units.
- Half-court booking consumes 1 unit.
- A slot has capacity of 2 units.
- If 1 unit is used, slot becomes `PARTIALLY_BOOKED`.
- If 2 units are used, slot becomes `BOOKED`.
- Cancelling a booking recalculates slot status.
- Offline bookings are marked confirmed and successful immediately.

Concurrency protection:

The booking repository uses a transaction and row locking:

```sql
SELECT * FROM "Slot"
WHERE id = <slotId>
FOR UPDATE
```

This prevents two users from booking the same slot at the same time.

### 11.4 Payment Module

Files:

- `server/src/modules/payment/payment.routes.js`
- `server/src/modules/payment/payment.controller.js`
- `server/src/modules/payment/payment.service.js`
- `server/src/modules/payment/payment.validation.js`
- `server/src/modules/payment/payment.repo.js`

Endpoints:

```text
POST /api/payments/create-order
POST /api/payments/verify
POST /api/payments/cancel
```

Create order flow:

1. User selects turf, court, slot, and booking type.
2. Backend creates a pending booking in a transaction.
3. Backend calculates booking amount from court/slot pricing.
4. Backend calculates platform fee and owner share.
5. Backend creates Razorpay order.
6. Backend stores payment record with `PENDING` status.
7. Frontend receives Razorpay checkout details.

Verify payment flow:

1. Frontend receives Razorpay payment response.
2. Frontend sends order ID, payment ID, signature, and booking ID.
3. Backend fetches matching payment record.
4. Backend verifies HMAC SHA-256 signature.
5. If valid, payment is marked `SUCCESS`.
6. Booking is marked `CONFIRMED`.
7. If invalid, booking is cancelled and payment is failed.

Cancel payment flow:

1. Used when user closes Razorpay popup or payment fails.
2. Backend verifies booking belongs to the user.
3. Pending booking is cancelled.
4. Payment is marked failed.
5. Slot capacity is released.

### 11.5 System Module

File:

- `server/src/modules/system/system.routes.js`

Endpoint:

```text
GET /api/system/time
```

Returns server time in UTC.

## 12. End-to-End User Flows

### 12.1 Player Online Booking Flow

```text
Register/Login
  -> Browse home or turfs page
  -> Open turf details
  -> Select court
  -> Select date
  -> Select available slot
  -> Choose full/half court if supported
  -> Create payment order
  -> Razorpay checkout
  -> Verify payment
  -> Booking confirmed
  -> Slot status updated
  -> Player can view booking in dashboard
```

Frontend files involved:

- `Login.tsx`
- `Register.tsx`
- `Home.tsx`
- `Turfs.tsx`
- `TurfDetails.tsx`
- `paymentService.ts`
- `Dashboard.tsx`

Backend files involved:

- Auth module
- Turf module
- Payment module
- Booking repository

### 12.2 Owner Facility Setup Flow

```text
Register as OWNER
  -> Redirect to owner dashboard
  -> Create turf facility
  -> Add facility images and details
  -> Add courts
  -> Add pricing
  -> Generate slots
  -> Facility becomes visible to players
```

Frontend files involved:

- `Register.tsx`
- `OwnerTurfs.tsx`
- `TurfModal.tsx`
- `CourtModal.tsx`
- `ManageSlotsModal.tsx`

Backend files involved:

- Auth module
- Turf module
- Upload middleware

### 12.3 Owner Slot Management Flow

```text
Owner dashboard
  -> Select court
  -> Open Manage Slots
  -> Generate slots for date range
  -> View existing slots by date
  -> Block/unblock manual slots
  -> Mark full day as holiday
```

Backend details:

- Slot times are stored in UTC.
- Owner-entered dates and times are treated as IST and converted before storing.
- Bulk generation uses `createMany` with `skipDuplicates`.

### 12.4 Half-Court Booking Flow

```text
Owner enables half-court booking on court
  -> Owner sets half-court price
  -> Player selects half court
  -> Booking consumes 1 court unit
  -> Slot becomes PARTIALLY_BOOKED
  -> Another half-court booking can consume remaining unit
  -> Slot becomes BOOKED
```

Important implementation detail:

- Full booking = 2 units.
- Half booking = 1 unit.
- Maximum slot capacity = 2 units.

This is handled in `server/src/modules/booking/booking.repo.js`.

### 12.5 Offline Booking Flow

```text
Owner opens Offline Booking
  -> Selects court
  -> Selects date
  -> Selects slot
  -> Enters guest name and phone
  -> Enters collected amount
  -> Backend creates confirmed booking
  -> Slot status is updated
```

Offline booking is useful for:

- Walk-in customers.
- Phone bookings.
- Owners who collect payment outside the app.

## 13. API Endpoint Summary

### Auth

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/register` | No | Create user/owner account |
| POST | `/api/auth/login` | No | Login and receive JWT |
| GET | `/api/auth/profile` | Yes | Get current profile |
| PATCH | `/api/auth/profile` | Yes | Update your own name and phone |
| POST | `/api/auth/change-password` | Yes | Change password (needs the current one; rate limited) |
| DELETE | `/api/auth/account` | Player | Delete your own account (needs the password; anonymised like an admin deletion; owners go through support) |
| POST | `/api/auth/push-token` | Yes | Save this phone's Expo push token for the account (`{ token, platform }`) |
| POST | `/api/auth/push-token/remove` | No | Sign-out: stop pushes to this phone (`{ token }`) |

### Turfs, Courts, Slots

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/turfs` | No | List all turfs |
| GET | `/api/turfs/:id` | No | Get turf details with courts and future slots |
| GET | `/api/turfs/my-turfs` | Owner/Admin | Get owner facility |
| POST | `/api/turfs` | Owner/Admin | Create turf |
| PUT | `/api/turfs/:id` | Owner/Admin | Update turf |
| POST | `/api/turfs/:id/courts` | Owner/Admin | Add court |
| PUT | `/api/turfs/courts/:courtId` | Owner/Admin | Update court |
| DELETE | `/api/turfs/courts/:courtId` | Owner/Admin | Delete court |
| POST | `/api/turfs/courts/:id/slots` | Owner/Admin | Add one slot |
| POST | `/api/turfs/courts/:id/slots/bulk` | Owner/Admin | Generate slots |
| PATCH | `/api/turfs/slots/:slotId` | Owner/Admin | Update slot status |
| POST | `/api/turfs/courts/:id/holiday` | Owner/Admin | Block full date |
| POST | `/api/turfs/courts/:id/slots/bulk-block` | Owner/Admin | Block time range |
| POST | `/api/turfs/:id/court-sets` | Owner | Create a court set (N tennis / pickleball / badminton courts at once) |
| PUT | `/api/turfs/court-sets/:setId` | Owner | Rename / re-price a set (applies to every court) |
| DELETE | `/api/turfs/court-sets/:setId` | Owner | Delete a set and its courts (refused if any was ever booked) |
| POST | `/api/turfs/court-sets/:setId/courts` | Owner | Add courts to a set (max 30) |
| POST | `/api/turfs/court-sets/:setId/slots/bulk` | Owner | Generate slots for all or chosen courts |
| POST | `/api/turfs/court-sets/:setId/holiday` | Owner | Block a date for all or chosen courts |
| POST | `/api/turfs/court-sets/:setId/slots/bulk-block` | Owner | Block a time range for all or chosen courts |

### Bookings

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/bookings` | User | Deprecated online booking route; returns 410 |
| GET | `/api/bookings/mybookings` | User | Player booking list |
| POST | `/api/bookings/:id/cancel` | User | Player cancels their own booking (full refund; refused once the game has started or inside the cutoff) |
| GET | `/api/bookings/owner` | Owner/Admin | Owner booking list |
| PATCH | `/api/bookings/:id/status` | Owner/Admin | Update booking status (a game that has already been played cannot be cancelled) |
| POST | `/api/bookings/offline` | Owner/Admin | Create offline booking |
| POST | `/api/bookings/owner/check-in` | Owner/Admin | Check in an entry pass (`early: true` lets a player in before check-in opens, same day only). A refusal carries `code` (CANCELLED, NOT_PAID, FINISHED, TOO_EARLY, OTHER_VENUE, NOT_FOUND) and `details` for the gate screens |
| POST | `/api/bookings/owner/check-in/undo` | Owner/Admin | Take back a check-in (the wrong pass was scanned) |

### Offers and owner applications

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/offers/rewards` | User | The player's loyalty rewards: progress and whether one is unlocked ("Unlocked" screen) |
| GET | `/api/owner-onboarding/applications/:id` | No (the id is the key) | Where an owner application stands, for the device that sent it ("In review", "You're in", "Not this time") |

### Payments

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| POST | `/api/payments/create-order` | User | Create pending booking and Razorpay order |
| POST | `/api/payments/verify` | User | Verify Razorpay signature and confirm booking |
| POST | `/api/payments/cancel` | User | Cancel pending payment and release slot |

### System

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| GET | `/api/system/time` | No | Server time utility |
| GET | `/health` | No | API health check |

A 401 with `code: SESSION_ENDED` also carries `reason` (PASSWORD_CHANGED, PASSWORD_RESET_BY_ADMIN or SIGNED_OUT_BY_ADMIN) and `endedAt`, for the "Signed out" screen (design `mobile/design/gate-and-account-moments`).

## 14. Local Setup

### 14.1 Start PostgreSQL

From the project root:

```bash
docker compose up -d
```

This starts PostgreSQL with:

```text
Host port: 5433
Container port: 5432
Database: bookmyturf
User: postgres
Password: password123
```

### 14.2 Backend Environment

Create `server/.env`:

```env
DATABASE_URL="postgresql://postgres:password123@localhost:5433/bookmyturf?schema=public"
JWT_SECRET="replace-with-a-long-random-secret"
CLIENT_URL="http://localhost:5173"
PORT=5000

RAZORPAY_KEY_ID="your_razorpay_key_id"
RAZORPAY_KEY_SECRET="your_razorpay_key_secret"
PLATFORM_COMMISSION_PERCENT=3
```

### 14.3 Client Environment

Create `client/.env`:

```env
VITE_API_URL="http://localhost:5000/api"
VITE_IMAGE_BASE_URL="http://localhost:5000"
VITE_RAZORPAY_KEY_ID="your_razorpay_key_id"
```

### 14.4 Install Dependencies

Backend:

```bash
cd server
npm install
```

Frontend:

```bash
cd client
npm install
```

### 14.5 Apply Database Schema

From `server/`:

```bash
npx prisma generate
npx prisma migrate dev
```

### 14.6 Run the App

Backend:

```bash
cd server
npm run dev
```

Frontend:

```bash
cd client
npm run dev
```

Default local URLs:

```text
Frontend: http://localhost:5173
Backend:  http://localhost:5000
Health:   http://localhost:5000/health
API:      http://localhost:5000/api
```

## 15. Environment Variables

Backend variables:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string for Prisma |
| `JWT_SECRET` | Secret key for signing/verifying JWT tokens |
| `EMAIL_OTP_SECRET` | Backend-only secret (at least 32 bytes in production) used to hash signup verification codes |
| `RESEND_API_KEY` | Backend-only Resend API key for verification and transactional email |
| `RESEND_FROM_EMAIL` | Sender address verified in Resend, optionally formatted as `TurfArena <bookings@your-domain>` |
| `BOOKING_WORKER_INTERVAL_MS` | Polling interval for expiry, refund, email and push outbox workers |
| `EXPO_ACCESS_TOKEN` | Optional. Only once "Enhanced security for push notifications" is on for the Expo project |
| `CLIENT_URL` | Website origin(s) allowed by CORS, comma-separated (apex and www); the first is used in email links |
| `LOG_FORMAT` | `json` for one JSON line per log entry (always on in production) |
| `PORT` | Backend port |
| `RAZORPAY_KEY_ID` | Razorpay key ID |
| `RAZORPAY_KEY_SECRET` | Razorpay key secret |
| `RAZORPAY_WEBHOOK_SECRET` | Separate signing secret configured for the Razorpay webhook endpoint |
| `RAZORPAY_AUTOMATIC_CAPTURE_CONFIRMED` | Production startup attestation; set to `true` only after confirming Dashboard auto-capture |
| `PAYMENT_MODE` | Must be `RAZORPAY` in production; `MOCK` is local development only |
| `UPLOAD_STORAGE` | `local` for development or `s3` for production |
| `AWS_REGION`, `S3_BUCKET` | Production S3 destination; use the backend instance/task IAM role for credentials |
| `S3_PUBLIC_BASE_URL` | HTTPS CloudFront base URL for uploaded images in production |
| `TRUST_PROXY_HOPS` | Number of trusted reverse-proxy hops used to derive client IPs for rate limiting |
| `PLATFORM_COMMISSION_PERCENT` | Platform commission percentage |

Frontend variables:

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Base API URL |
| `VITE_IMAGE_BASE_URL` | Base URL for uploaded images |
| `VITE_RAZORPAY_KEY_ID` | Razorpay checkout public key |

## 16. Security Notes

Implemented security-related features:

- Passwords are hashed using bcrypt.
- JWT authentication protects private routes.
- Owner/admin authorization protects facility management APIs.
- Zod validates request payloads.
- Multer accepts only images and enforces a 10 MB file limit.
- Prisma reduces SQL injection risk for normal ORM queries.
- Raw SQL for slot locking uses Prisma template parameters.
- Payment verification uses Razorpay HMAC signature validation.
- Backend hides stack traces in production.

Security improvements to mention honestly:

- Add refresh tokens or shorter JWT expiry for stronger session security.
- Add input sanitization for text fields that are later rendered.
- Add stricter CORS configuration for production.
- Add centralized logging and audit logs for owner actions.
- Use a shared rate-limit store when running multiple API instances.

## 17. Key Engineering Decisions

### 17.1 Route-Controller-Service-Repository Pattern

The backend separates responsibilities clearly:

- Routes define endpoint paths and middleware.
- Controllers handle HTTP-specific request/response work.
- Services implement business rules.
- Repositories isolate Prisma database operations.

This makes the code easier to test, debug, and extend.

### 17.2 Slot Booking Uses Transactions and Locks

The biggest correctness challenge is avoiding double booking.

The backend solves this by:

- Opening a database transaction.
- Locking the selected slot row with `FOR UPDATE`.
- Checking current slot status.
- Checking existing booking units.
- Updating slot status inside the same transaction.
- Creating booking inside the same transaction.

This prevents race conditions when multiple users attempt to book the same slot.

### 17.3 Half-Court Booking Uses Capacity Units

Instead of creating a separate table for half-courts, the system models capacity:

```text
FULL booking = 2 units
HALF booking = 1 unit
Maximum slot capacity = 2 units
```

Slot status is derived from consumed units:

```text
0 units -> AVAILABLE
1 unit  -> PARTIALLY_BOOKED
2 units -> BOOKED
```

This keeps the model simple while supporting both full and half bookings.

### 17.4 Shared Court Groups

Some grounds can be listed as both cricket and football. The backend supports this by creating linked courts with the same `sharedCourtGroupId`.

Benefits:

- Players can discover the ground under different sports.
- Owners do not need to manage completely separate physical availability.
- Slot blocking/status changes can be synchronized across linked courts.

### 17.5 Payment-First Online Booking

The old direct booking endpoint is disabled with HTTP 410. Online bookings now go through the payment module.

Reason:

- A booking should not be confirmed unless payment succeeds.
- Pending booking holds slot capacity during checkout.
- Failed or cancelled payment releases the slot.

## 18. Current Limitations

These are useful to discuss in interviews as future improvements:

- Development uploads are stored on disk; production startup requires S3-backed uploads.
- No automated test suite is currently present.
- Auth state stores user in localStorage; a more secure setup could use httpOnly cookies.
- Razorpay webhook delivery must be configured in the merchant Dashboard.
- Admin-specific UI is not implemented even though the role exists.
- Auth and owner-application rate limits use shared PostgreSQL counters. Apply all migrations before starting application instances.
- Owner can currently have only one turf by service rule.
- Some frontend types use `any`; stronger domain types would improve maintainability.
- No pagination is currently implemented for turfs or bookings.
- Email verification and transactional booking/payment/cancellation/refund notifications use a database outbox and Resend; delivery requires a verified sender domain and configured backend secrets.

## 19. Future Enhancements

Practical next steps:

- Add automated tests for booking transactions and payment verification.
- Configure live Razorpay webhooks and monitor delivery/reconciliation.
- Add search by distance using latitude/longitude.
- Add maps UI for turf discovery.
- Add refund workflow for cancelled online bookings.
- Add owner analytics dashboard with revenue charts and slot utilization.
- Add admin dashboard for approving turfs and resolving disputes.
- Add Resend delivery webhooks and monitoring for bounce, complaint, and delivery events.
- Add pagination and server-side filtering for marketplace and booking pages.
- Add recurring slot templates.

## 20. Resume Bullet Points

Use these bullets depending on resume space:

- Built a full-stack turf booking platform with React, TypeScript, Express, Prisma, and PostgreSQL, supporting player and owner workflows.
- Implemented JWT authentication with role-based authorization for players, turf owners, and admins.
- Designed a normalized Prisma schema for users, turfs, courts, slots, bookings, and payments.
- Implemented race-condition-safe booking logic using PostgreSQL transactions and row-level locking.
- Integrated Razorpay payment flow with pending bookings, HMAC signature verification, cancellation handling, and platform fee calculation.
- Built an owner dashboard for turf registration, court management, bulk slot generation, holiday blocking, and offline booking entry.
- Added half-court booking support using a capacity-unit model that supports partially booked slots.
- Created reusable frontend API services with Axios interceptors for token-based requests.
- Built a responsive React UI with route-based player and owner experiences.
- Prepared AWS deployment documentation covering EC2, RDS, S3, CloudFront, Route 53, ACM, ALB, and IAM.

Short version:

> Developed TurfArena, a full-stack sports venue booking app with React, Express, Prisma, PostgreSQL, JWT auth, Razorpay payments, role-based dashboards, slot scheduling, offline bookings, and concurrency-safe booking transactions.

## 21. Interview Explanation Script

Use this as a spoken answer:

> TurfArena is a full-stack turf booking application. Players can browse turfs, filter courts by sport, select available slots, and pay online through Razorpay. Turf owners have a separate dashboard where they can create a facility, add courts, configure pricing, generate slots in bulk, block holidays, and create offline bookings for walk-in customers.
>
> The frontend is built with React, TypeScript, Vite, React Router, Redux Toolkit, and Axios. I separated API calls into service files like authService, turfService, bookingService, and paymentService. The backend uses Express with a route-controller-service-repository structure. Prisma ORM connects to PostgreSQL.
>
> The most important backend part is booking correctness. When a user books a slot, the backend creates a transaction and locks the slot row using `FOR UPDATE`. It checks whether the slot is available, whether it is already booked, and whether half-court capacity is still available. Then it updates the slot status and creates the booking within the same transaction, which prevents double booking.
>
> Payments are handled through Razorpay. The system first creates a pending booking and Razorpay order. After checkout, the backend verifies the Razorpay signature using HMAC SHA-256. If verification succeeds, the booking becomes confirmed. If the user closes checkout or payment fails, the pending booking is cancelled and slot capacity is released.
>
> The project also supports owner-side offline bookings, shared cricket/football courts, weekend pricing, image uploads, and deployment planning for AWS.

## 22. Common Interview Questions and Answers

### What problem does this application solve?

It digitizes turf booking. Players can discover venues and book available slots online, while owners can manage inventory, pricing, and bookings from a dashboard.

### Why did you separate controllers, services, and repositories?

To keep responsibilities clean. Controllers handle HTTP requests and responses, services handle business rules, and repositories handle database queries. This improves maintainability and makes the backend easier to test.

### How do you prevent double booking?

The booking repository uses a database transaction and locks the selected slot row with `FOR UPDATE`. It checks capacity and updates slot status before creating the booking, all inside the same transaction.

### How does half-court booking work?

Each slot has a capacity of 2 units. A full-court booking consumes 2 units. A half-court booking consumes 1 unit. If one unit is used, the slot becomes `PARTIALLY_BOOKED`. If two units are used, it becomes `BOOKED`.

### How is Razorpay integrated?

The backend creates a pending booking and Razorpay order. The frontend opens Razorpay checkout. After payment, the frontend sends payment details to the backend. The backend verifies the signature using the Razorpay secret and confirms the booking only if verification succeeds.

### What happens if payment fails?

The pending booking is cancelled, payment status is marked failed, and slot capacity is released.

### How do owners generate slots?

Owners choose a date range, days of week, start time, end time, and duration. The backend loops through the selected dates and creates time slots using Prisma `createMany` with `skipDuplicates`.

### Why store slot times in UTC?

UTC avoids ambiguity and makes backend storage consistent. The application converts owner-entered IST date/time into UTC before saving.

### How are concurrent bookings handled?

Each bookable resource and start time has a capacity-window row. Booking, cancellation, payment, expiry, and owner slot changes lock that row and its slots in a consistent order, then recalculate capacity from active bookings. Full bookings use two capacity units and half bookings use one.

Pending online bookings hold capacity for five minutes by default. The duration is configurable with `BOOKING_HOLD_DURATION_MINUTES`. An in-process scheduled worker expires holds; multiple application instances coordinate through PostgreSQL row locks.

### How are late payments and refunds handled?

Checkout verification fetches the payment from Razorpay and confirms only a captured payment. A signed Razorpay webhook is also mounted at `/api/payments/razorpay/webhook`. A captured payment for an expired or cancelled booking is recorded without restoring the booking, then queued for an idempotent Razorpay refund. The worker reconciles uncertain refund responses with Razorpay and records provider-confirmed completion.

## 23. Code Walkthrough Order

When explaining the project to someone, use this order:

1. Start with `client/src/App.tsx` to explain routing.
2. Show `client/src/services/api.ts` to explain how API calls are made.
3. Show `client/src/pages/TurfDetails/TurfDetails.tsx` to explain the booking UI.
4. Show `server/src/app.js` to explain backend route mounting.
5. Show `server/src/modules/payment/payment.service.js` to explain payment order and verification.
6. Show `server/src/modules/booking/booking.repo.js` to explain transaction-safe slot booking.
7. Show `server/prisma/schema.prisma` to explain the database design.
8. Show `client/src/pages/owner/OwnerTurfs/OwnerTurfs.tsx` and `ManageSlotsModal.tsx` to explain the owner workflow.

## 24. Production Deployment Notes

The included `AWS_DEPLOYMENT_GUIDE.md` describes a production architecture:

```text
Users
  -> Route 53
  -> CloudFront + S3 for React frontend
  -> Application Load Balancer
  -> EC2 running Express backend
  -> RDS PostgreSQL
  -> S3 for images
```

Development can store uploaded images on backend disk. Production startup requires S3 storage; the backend validates JPEG, PNG, and WebP file signatures and uploads them to the configured bucket. Set `S3_PUBLIC_BASE_URL` to the HTTPS CloudFront URL serving that bucket.

Container: `server/Dockerfile` builds the API image (`docker build -t turfarena-api server`). On start it runs `prisma migrate deploy`, then the API with its background workers; it stops gracefully on SIGTERM. All settings come from environment variables. Logs are JSON lines with a request id (`X-Request-Id`). CI (`.github/workflows/ci.yml`) runs the server, website and app checks on every push.

Production checklist:

- Build frontend with `npm run build`.
- Host frontend build on S3 + CloudFront.
- Run backend on EC2 or a container service.
- Use RDS PostgreSQL.
- Store secrets outside source code.
- Use HTTPS through ACM and ALB.
- Configure strict CORS.
- Run Prisma migrations against production database.
- Configure live Razorpay keys and automatic capture in the Razorpay Dashboard. The API verifies the Checkout signature, fetches payment status and amount server-side, and confirms only captured payments. Razorpay recommends auto-capture and validating both callback signatures and webhooks.
- Configure a Razorpay webhook for `payment.captured`, `payment.failed`, `refund.processed`, and `refund.failed`, using the public HTTPS endpoint `/api/payments/razorpay/webhook` and store its separate signing secret in `RAZORPAY_WEBHOOK_SECRET`.
- Set `PAYMENT_MODE=RAZORPAY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_AUTOMATIC_CAPTURE_CONFIRMED=true` only after checking the Dashboard setting. Configure `BOOKING_HOLD_DURATION_MINUTES` and worker retry settings as needed.
- Set `UPLOAD_STORAGE=s3`, `AWS_REGION`, `S3_BUCKET`, and `S3_PUBLIC_BASE_URL`; use an EC2/task IAM role with least-privilege `s3:PutObject` and `s3:DeleteObject` permissions for the image prefix.
- Ensure only one worker loop runs per application process and allow all instances to reach the same PostgreSQL database; database row locks and `SKIP LOCKED` coordinate work across instances.
- Add logs and monitoring.

## 25. Quick Mental Model

Think of the app as four connected systems:

1. Identity system:
   Users register/login and receive JWT tokens.

2. Inventory system:
   Owners create turfs, courts, images, prices, and slots.

3. Booking system:
   Players reserve slot capacity safely using transactions.

4. Payment system:
   Razorpay confirms money movement before booking becomes final.

That is the cleanest way to explain the project in an interview.

## 26. Booking Concurrency Tests

The backend integration tests require a dedicated PostgreSQL database because they create and remove fixtures. Apply migrations to an isolated test database, then run:

```bash
cd server
DATABASE_URL="postgresql://.../bookmyturf_test?schema=public" npx prisma migrate deploy
TEST_DATABASE_URL="postgresql://.../bookmyturf_test?schema=public" npm test
```

When `TEST_DATABASE_URL` is unset, the integration suite is reported as skipped instead of aborting `npm test`. The tests cover concurrent shared-court bookings, full and half capacity, missing and mismatched linked slots, multi-slot booking groups (including all-or-nothing conflicts and one-payment confirmation), payment and expiry races, booking rollback, duplicate payment callbacks, and refund retries/reconciliation.

# TurfArena

## 27. Chat Assistant

A role-aware assistant in the website and the app. It shows **one screen at a time**, like a small app: a header with Back, the screen's title and Close; the screen (text, buttons, choices); and an ask bar at the bottom. It opens on a grid of tiles for the signed-in role. Every screen is built by the server from live data (free, instant, always the same).

**Typing.** Text typed in the ask bar goes to the server first, which matches it to a menu screen without AI (`menu/menu.match.js`: sports, days such as "tomorrow", "kal" or "12 dec", times such as "evening" or "7 pm", booking codes, match codes, and common requests per role). "Football tomorrow evening" opens the free slots straight away; "cancel my booking" opens the bookings to cancel. Only text that matches nothing goes to the AI (Claude, from Anthropic, or Gemini while testing), and its answer shows as a screen. If the AI is off, used up or fails, the main menu shows instead ("Try one of these").

**The menu** (`server/src/modules/chat/menu/`, `POST /api/chat/menu` with `{ step, params }` for a tap or `{ text }` for typed text): no AI call, nothing saved, no daily limit (a per-minute limit only), and it works without an API key. A typed match answers with `matched: true`; no match answers with the main menu and `unmatched: true`, and the apps then ask the AI.

- Players: book a game (sport, then venue, then free slots with booking buttons; the day and time of day are chips on the slots screen; the sport is skipped when every venue has the same one, and the venue when there is only one), my bookings (details, refund if cancelled now), cancel or refund (where is my refund, refund rules), offers (mine and a venue's), venue info, live cricket (my matches, watch with a code), help topics.
- Owners: today (games and earnings), bookings (by day, cancelled, find by name or code), my venues (courts, prices, how far slots are open), offers (and what may be created), how-tos.
- Admins: needs attention, stuck refunds, find a booking, person, venue or payment, today's numbers, the activity log (super admin only), settings and rules, how-tos.

Each step (`menu.player.js`, `menu.owner.js`, `menu.admin.js`) answers with a screen: a title, text, buttons (cards) and choices. A choice is a row (next step), a chip (a filter on the same screen, such as the day; tapping one swaps the screen, so Back skips it) or a tile (main menu, with an icon name both apps map to their own icon). The server checks every step against the account's role and gets its data through the same tools the AI uses, so the menu and the AI always agree. Help topics for people are in `menu/menu.help.js`; every number in them is filled in live.

**What it can and cannot do.** It only reads, through lookups ("tools") that wrap the same services the apps use, as the signed-in account. It never books, pays, cancels, refunds or changes settings: for those it adds a button that opens the right screen already filled in. The server picks the tools from the account's role, so a player can never reach owner or admin data, whatever they type.

**Where the code is.**

| Part | Path |
| --- | --- |
| Server module (routes, reply loop, store) | `server/src/modules/chat/` |
| The only file that calls Claude | `server/src/modules/chat/provider/claude.provider.js` |
| Tools (one file per role) | `server/src/modules/chat/tools/` |
| Instructions | `server/src/modules/chat/prompts/*.md` |
| Help articles for the AI (how features work) | `server/src/modules/chat/knowledge/*.md` |
| Menu steps, typed-text matching and help topics for people | `server/src/modules/chat/menu/` |
| Website panel | `client/src/features/chat/` |
| App screen | `mobile/src/features/chat/`, `mobile/src/app/chat/` |
| Tests | `server/tests/chat.test.js`, `server/tests/chat-database.test.js`, `server/tests/chat-menu.test.js`, `server/tests/chat-match.test.js` (typed text → screen) |
| Questions with expected behaviour | `server/tests/chat-evals/cases.json` |

**API** (`/api/chat`, signed-in only): `GET /status` (`menu` is always true; `enabled` says whether typing works), `POST /menu`, `GET /conversations`, `GET /conversations/:id`, `DELETE /conversations/:id` (kept for support; the apps no longer show a chat list), `POST /messages` (`{ conversationId?, text }`; streams Server-Sent Events with `Accept: text/event-stream`: `start`, `status`, `text`, `card`, `done`; otherwise one JSON reply), `POST /messages/:id/feedback`.

**Setup.** Set `ANTHROPIC_API_KEY` in `server/.env` (backend secrets only). Without it the menu still works and typed text the menu can't match shows the main menu instead. For free testing, `CHAT_PROVIDER=gemini` with `GEMINI_API_KEY` answers typed questions with Google Gemini instead (those chats cost nothing in the spend estimate and cannot be continued on Claude). The super admin controls it in Admin > Settings: on/off, the model (Claude Opus 5.5 by default, or Sonnet 5.5 / Haiku 5.5), messages per person per day, and a daily spend limit in rupees. Chats are deleted 90 days after their last message.

**Edge cases handled.** Daily and per-minute limits; a chat lock so two tabs cannot reply at once; read-only chats after a role change; a turn limit per chat; stopping mid-reply; Claude busy, declined or cut off; a refused API key or request pauses typed questions for a few minutes, so people get the menu instead of errors; replies are capped at 3 lookup rounds and 30 seconds; lookups that fail or time out (the assistant says so instead of guessing); prompt injection inside venue text; never asking for OTPs, passwords or card details.

### Keeping the assistant in step with the app (do this with every feature change)

The assistant must change whenever the app does. When you change a feature (booking, cancellation and refunds, offers, court sets, live scoring, owner or admin screens):

1. **Live numbers are never written into the assistant.** Refund steps, cancel cutoffs, the booking window, fees, offer limits, prices and slots come from tools at the moment of the answer, so an admin's change reaches the assistant at once. Keep it that way: if you add a setting, expose it through `get_policies` or `admin_settings`, not in an article.
2. **Update the tool** that wraps the feature in `server/src/modules/chat/tools/` (new fields, renamed functions, new screens for buttons in `common.tools.js` and both apps' `chatRoutes.ts`).
3. **Update the help article** in `server/src/modules/chat/knowledge/` that describes it. Each article lists the code it covers (`covers:`); add new files there.
4. **Update the menu**: the step that shows the feature in `server/src/modules/chat/menu/` (new choices, new fields), and its help topic in `menu/menu.help.js` (then set the topic's `reviewed` date to today). A new screen needs a card route in both apps' `chatRoutes.ts`.
5. **Run the checks:**
   - `cd server && npm test` (the chat tests fail if an article covers a file that moved, contains a price or percent, or if a tool's wrapped function was renamed; the menu test walks every option for each role and fails on a broken step, a help topic with a hard-coded number, or a discouraging owner figure).
   - `npm run chat:check` lists articles and help topics whose covered code changed after they were last reviewed.
   - Before a release, or after changing a prompt, tool, article or model: `npm run chat:eval -- --yes` asks the real assistant every question in `tests/chat-evals/cases.json` (costs a little money; add cases for new features).

## 28. Push Notifications, Crash Reports and App Updates

Push notifications are app-only (the website keeps its emails). Server code: `server/src/core/services/push-messages.js` (what is said, to whom), `push-outbox.repo.js` (queue and phone tokens), `push.service.js` (Expo's push API) and `core/workers/push-notification.worker.js`.

- **What is pushed.** Players: booking confirmed ("You're booked"), a paid game called off by the venue or TurfArena, a payment that arrived after the slot hold ended, refund sent, refund held up. Owners: every new online booking ("New booking at …"; tapping it opens Bookings with that entry code). Not pushed: things the person just did on screen (their own cancel or reschedule, a failed payment) and walk-ins.
- **How.** Pushes are written to `PushOutbox` in the same transaction as the change, next to the email (`enqueueBookingEmail` queues both), so a rolled-back change never notifies. The background worker sends them with retries (up to 6 attempts) in batches of 100.
- **Which phones.** `PushToken` rows are saved by the app after sign-in and on launch (`POST /api/auth/push-token`) and removed on sign-out. A token moves to whoever signed in on that phone last. A phone that hasn't reported in since the account's sessions last ended (password change, signed out everywhere) is skipped and forgotten, as are deleted or suspended accounts, tokens Expo reports as `DeviceNotRegistered`, and tokens not seen for 120 days. Expo's delivery receipts are not checked yet.
- **Setup.** No server key is needed. The app needs a development or store build with an EAS project id and FCM/APNs credentials (`mobile/README.md`). Android shows pushes on the "Booking updates" channel, which the app creates (`PUSH_CHANNEL_ID`).
- **Crash reports** (app): Sentry, errors only and no personal data, off until `EXPO_PUBLIC_SENTRY_DSN` is set.
- **Over-the-air updates** (app): EAS Update on the `preview` and `production` channels, downloaded quietly and applied on the next launch. Store-only updates still use the "Oldest app version allowed" setting.
- **Assistant.** Help topic `notifications` (`menu/menu.help.js`) and `knowledge/notifications.md`; typed words like "notifications" or "alerts" open it.

