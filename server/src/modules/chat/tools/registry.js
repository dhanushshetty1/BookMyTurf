// The lookups ("tools") the assistant may use, and the one place that runs them.
//
// Rules every tool follows:
// - Only reads. Bookings, cancellations, payments and admin changes stay in the apps' screens.
// - Who is asking comes from ctx.user (the signed-in account), never from the model's input.
// - The server picks the tools for the account's role; a tool another role owns is refused here
//   even if the model names it.
// - Returns only the fields the answer needs: never password hashes, tokens, OTPs or payment ids.
import { z } from 'zod';
import { LIMITS } from '../chat.config.js';
import { logger } from '../../../core/config/logger.js';

/**
 * A tool. `input` is a Zod object (or a function of the role, for tools whose choices differ per
 * role); `status` is the line the apps show while it runs; `run(input, ctx)` returns plain data.
 */
export const defineTool = ({ name, description, roles, input, status = null, run }) => ({ name, description, roles, input, status, run });

/** JSON Schema for Claude from a Zod schema (without the noise Claude does not need). */
const jsonSchemaOf = (schema) => {
  const json = z.toJSONSchema(schema);
  delete json.$schema;
  const tidy = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'integer') {
      if (node.minimum === Number.MIN_SAFE_INTEGER) delete node.minimum;
      if (node.maximum === Number.MAX_SAFE_INTEGER) delete node.maximum;
    }
    for (const value of Object.values(node)) tidy(value);
  };
  tidy(json);
  return json;
};

const schemaFor = (tool, role) => (typeof tool.input === 'function' ? tool.input(role) : tool.input);

/** A short, readable reason the input was refused, for the model to correct itself. */
const inputProblem = (error) => error.issues
  .slice(0, 4)
  .map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`)
  .join('; ');

const withTimeout = (promise, ms) => {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Lookup timed out'), { timedOut: true })), ms); }),
  ]).finally(() => clearTimeout(timer));
};

/** JSON for Claude, cut down if a result is unexpectedly large. */
const serialize = (value) => {
  const json = JSON.stringify(value ?? { ok: true });
  if (json.length <= LIMITS.maxToolResultChars) return json;
  return JSON.stringify({ truncated: true, note: 'Result was too long and has been cut. Ask a narrower question.', partial: json.slice(0, LIMITS.maxToolResultChars - 200) });
};

export const createToolRegistry = (tools) => {
  const byName = new Map(tools.map((tool) => [tool.name, tool]));
  const allowed = (tool, role) => tool && tool.roles.includes(role);

  const callTool = async (name, input, ctx) => {
    const tool = byName.get(name);
    if (!allowed(tool, ctx.user.role)) throw Object.assign(new Error(`There is no lookup called "${name}" here.`), { status: 404, unknownTool: true });
    const parsed = schemaFor(tool, ctx.user.role).safeParse(input ?? {});
    if (!parsed.success) throw Object.assign(new Error(inputProblem(parsed.error)), { status: 400, badInput: true });
    return withTimeout(Promise.resolve().then(() => tool.run(parsed.data, ctx)), LIMITS.toolTimeoutMs);
  };

  return {
    /** The tools a role may use, in a fixed order (a stable order keeps Claude's prompt cache warm). */
    forRole: (role) => tools.filter((tool) => tool.roles.includes(role)),

    /** Tool definitions for Claude's request. */
    definitions: (role) => tools
      .filter((tool) => tool.roles.includes(role))
      .map((tool) => ({ name: tool.name, description: tool.description, input_schema: jsonSchemaOf(schemaFor(tool, role)) })),

    /** The status line for a tool (null when it has none or is not the role's). */
    statusOf: (name, role) => (allowed(byName.get(name), role) ? byName.get(name).status : null),

    /**
     * Runs one lookup for the signed-in account and returns its plain data (used by the menu).
     * Same role check, input check and time limit as `run`; problems are thrown as 4xx errors.
     */
    call: (name, input, ctx) => callTool(name, input, ctx),

    /**
     * Runs one tool call for the signed-in account. Never throws: failures come back as
     * { isError: true, content } so Claude can explain them without guessing.
     */
    async run(call, ctx) {
      try {
        return { isError: false, content: serialize(await callTool(call.name, call.input, ctx)) };
      } catch (error) {
        if (error?.unknownTool) return { isError: true, content: `There is no lookup called "${call.name}" here.` };
        if (error?.badInput) return { isError: true, content: `The lookup input was not valid (${error.message}). Fix it and try again.` };
        // Errors meant for people (not found, not allowed, past the booking window) are passed on.
        if (Number.isInteger(error?.status) && error.status < 500) return { isError: true, content: error.message };
        if (error?.timedOut) return { isError: true, content: 'This lookup took too long. Say so and suggest trying again in a moment.' };
        logger.error(`Chat tool ${call.name} failed`, error);
        return { isError: true, content: 'This lookup failed. Do not guess the answer; say it could not be checked right now.' };
      }
    },
  };
};
