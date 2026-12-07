// Every assistant tool, in a fixed order. Adding a feature to the apps? Add or update the tool that
// wraps it here, and its help article in ../knowledge (see the README "Chat assistant" section).
import { createToolRegistry } from './registry.js';
import { getPolicies, showActionCard } from './common.tools.js';
import { PLAYER_TOOLS } from './player.tools.js';
import { OWNER_TOOLS } from './owner.tools.js';
import { ADMIN_TOOLS } from './admin.tools.js';

export const ALL_TOOLS = [getPolicies, ...PLAYER_TOOLS, ...OWNER_TOOLS, ...ADMIN_TOOLS, showActionCard];

export const toolRegistry = createToolRegistry(ALL_TOOLS);
