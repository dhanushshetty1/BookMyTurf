// The assistant wired to the real database, tools and Claude. Built on first use, after the
// server has loaded its .env (module imports run before app.js calls dotenv).
import prisma from '../../core/config/db.js';
import * as repo from './chat.repo.js';
import { createChatService } from './chat.service.js';
import { createClaudeProvider } from './provider/claude.provider.js';
import { createGeminiProvider } from './provider/gemini.provider.js';
import { createMenu } from './menu/menu.service.js';
import { toolRegistry } from './tools/index.js';

let instance = null;

const nameOf = async (userId) => (await prisma.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name || null;

/** Tests: answer with this service (e.g. one using a fake provider) instead. */
export const useChatService = (service) => { instance = service; };

export const chatService = () => {
  if (!instance) {
    instance = createChatService({
      provider: process.env.CHAT_PROVIDER === 'gemini' ? createGeminiProvider() : createClaudeProvider(),
      repo,
      tools: toolRegistry,
      nameOf,
    });
  }
  return instance;
};

let menu = null;

/** The tap-first menu (no AI, so it works without an API key). */
export const chatMenu = () => {
  if (!menu) menu = createMenu({ tools: toolRegistry, nameOf });
  return menu;
};
