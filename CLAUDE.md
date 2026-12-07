# TurfArena (BookMyTurf repo)

Sports venue booking: `server/` (Express + Prisma + PostgreSQL, plain JS ES modules), `client/` (React + Vite website), `mobile/` (Expo app; see `mobile/AGENTS.md`). `README.md` has the full notes.

## Rules for every change

- **Keep the website and the app in step**: the same feature and the same wording in both.
- **Keep the chat assistant in step** (`server/src/modules/chat/`). When you change a feature (bookings, cancellations and refunds, offers, court sets, live scoring, owner or admin screens), in the same change:
  1. update the tool that wraps it in `server/src/modules/chat/tools/` (and button routes in `common.tools.js` plus `client/src/features/chat/chatRoutes.ts` and `mobile/src/features/chat/chatRoutes.ts` when screens move);
  2. update its help article in `server/src/modules/chat/knowledge/` (never write prices, percents or durations there: tools look them up live);
  3. update its menu step in `server/src/modules/chat/menu/` and its help topic in `menu/menu.help.js` (set the topic's `reviewed` date); the menu is what most people use;
  4. run `cd server && npm test` and `npm run chat:check`; suggest `npm run chat:eval -- --yes` (costs money) when prompts, tools or articles changed.
  See README section 27 for details.
- Owner screens (and the assistant's owner tools) show only positive or neutral numbers: no occupancy, unsold slots, online/walk-in split or week-over-week comparisons.
- Admin changes go through `server/src/modules/admin/admin.service.js` with the activity log (`withAdminLog` / `recordAdminAction`).
- Money is shown as "Rs"; times are India time (IST).

## Checks

- Server: `cd server && npm test` (database tests need `TEST_DATABASE_URL` pointing at an isolated database).
- Website: `cd client && npm run lint && npx tsc -b`.
- App: `cd mobile && npm run lint && npm run typecheck && npm test`.
