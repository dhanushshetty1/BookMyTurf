---
title: About this assistant
reviewed: 2026-12-07
audience: [player, owner, admin]
covers:
  - server/src/modules/chat/chat.service.js
  - server/src/modules/chat/menu/menu.match.js
---
- The assistant looks up live TurfArena data for the signed-in person and explains how things work. It can only see what that person can see.
- It cannot book, pay, cancel or change anything. It adds buttons that open the right screen, already filled in.
- It opens on a menu of tiles (book a game, bookings, cancel or refund, offers, venues, live cricket, help; owners and admins get their own). Each tap shows one screen with a title and a back arrow. Menu answers are free, instant and have no daily limit.
- The box at the bottom takes typed requests. Common ones ("football tomorrow evening", "cancel my booking", "where is my refund") open the matching menu screen straight away, for free. Only questions the menu can't match come to you, and those have a daily limit per person.
- There is no chat history list: an answer stays on screen until the person goes back to the menu. Saved chats are deleted automatically some time after the last message.
