import express from 'express';
import { protect } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import { createRateLimit } from '../../core/middlewares/rate-limit.middleware.js';
import {
  deleteConversation, getConversation, getStatus, listConversations, openMenu, sendMessage, setFeedback,
} from './chat.controller.js';
import { conversationSchema, feedbackSchema, listSchema, menuSchema, sendMessageSchema } from './chat.validation.js';

// The in-app assistant. Signed-in accounts only; each account sees only its own chats.
const router = express.Router();
const MINUTE = 60_000;
const byAccount = (req) => req.user.id;

// A person types far slower than this; it stops a runaway client or script.
const messagesPerAccount = createRateLimit({ name: 'chat-send', windowMs: MINUTE, max: 6, keyOf: byAccount });
// Menu taps are free (no AI) but still read the database: generous, yet not unlimited.
const menuPerAccount = createRateLimit({ name: 'chat-menu', windowMs: MINUTE, max: 40, keyOf: byAccount });
const readsPerAccount = createRateLimit({ name: 'chat-read', windowMs: MINUTE, max: 60, keyOf: byAccount });

router.use(protect);
router.get('/status', readsPerAccount, getStatus);
router.get('/conversations', readsPerAccount, validateRequest(listSchema), listConversations);
router.get('/conversations/:id', readsPerAccount, validateRequest(conversationSchema), getConversation);
router.delete('/conversations/:id', readsPerAccount, validateRequest(conversationSchema), deleteConversation);
router.post('/menu', menuPerAccount, validateRequest(menuSchema), openMenu);
router.post('/messages', messagesPerAccount, validateRequest(sendMessageSchema), sendMessage);
router.post('/messages/:id/feedback', readsPerAccount, validateRequest(feedbackSchema), setFeedback);

export default router;
