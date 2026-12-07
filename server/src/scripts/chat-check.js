// npm run chat:check: is the assistant still in step with the app?
//
// Each help article in src/modules/chat/knowledge, and each menu help topic, lists the code it
// describes (`covers:`). This
// lists articles whose covered code changed (committed or not) after the article was last
// changed, and covered paths that no longer exist. Exit code 1 when anything needs a look, so it
// can run in CI. Update the article (and the tool wrapping that feature), then commit both.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { KNOWLEDGE_DIR, loadKnowledge } from '../modules/chat/chat.prompts.js';

// Only the end is trimmed: a status line starts with a space (" M path").
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trimEnd();
const root = git('rev-parse', '--show-toplevel');

/**
 * When a path (a file or a folder) last changed: with uncommitted changes, the newest modified
 * time among its changed files; otherwise its last commit (0 if never committed).
 */
const lastChanged = (relative) => {
  const changed = git('status', '--porcelain', '--untracked-files=all', '--', path.join(root, relative))
    .split('\n').filter(Boolean)
    .map((line) => path.join(root, line.slice(3).split(' -> ').pop().replace(/^"|"$/g, '')));
  if (changed.length) {
    const times = changed.filter((file) => fs.existsSync(file)).map((file) => fs.statSync(file).mtimeMs);
    return times.length ? Math.max(...times) : Date.now();
  }
  const stamp = git('log', '-1', '--format=%ct', '--', path.join(root, relative));
  return stamp ? Number(stamp) * 1000 : 0;
};

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const problems = [];

for (const article of loadKnowledge()) {
  const articlePath = path.relative(root, path.join(KNOWLEDGE_DIR, article.file));
  const articleChanged = lastChanged(articlePath);
  for (const covered of article.covers) {
    if (!fs.existsSync(path.join(root, covered))) {
      problems.push(`${article.file}: covers ${covered}, which no longer exists (moved or renamed?).`);
      continue;
    }
    const codeChanged = lastChanged(covered);
    if (codeChanged > articleChanged) {
      problems.push(`${article.file}: ${covered} changed (${day(codeChanged)}) after the article (${articleChanged ? day(articleChanged) : 'never committed'}).`);
    }
  }
}

// The menu's help topics: each says when it was last checked against its code.
const { HELP_TOPICS } = await import('../modules/chat/menu/menu.help.js');
for (const topic of HELP_TOPICS) {
  for (const covered of topic.covers) {
    if (!fs.existsSync(path.join(root, covered))) {
      problems.push(`help topic "${topic.key}" (menu/menu.help.js): covers ${covered}, which no longer exists.`);
      continue;
    }
    const codeChanged = day(lastChanged(covered));
    if (codeChanged > topic.reviewed) {
      problems.push(`help topic "${topic.key}" (menu/menu.help.js): ${covered} changed (${codeChanged}) after it was reviewed (${topic.reviewed}).`);
    }
  }
}

// Every tool and menu step must still load: a renamed or removed service function fails here.
try {
  const { toolRegistry } = await import('../modules/chat/tools/index.js');
  for (const role of ['USER', 'OWNER', 'ADMIN', 'SUPER_ADMIN']) toolRegistry.definitions(role);
  await import('../modules/chat/menu/menu.service.js');
} catch (error) {
  problems.push(`The assistant's tools do not load: ${error.message}`);
}

if (!problems.length) {
  console.log('Assistant help is in step with the code.');
  process.exit(0);
}
console.log('The assistant may be out of step with the app. For each line, check the article (and its tool) still describes what the code does:\n');
for (const line of problems) console.log(`- ${line}`);
console.log('\nUpdate the article in server/src/modules/chat/knowledge (even a reviewed date line is fine when nothing changed)'
  + ' or the help topic\'s text and `reviewed` date in menu/menu.help.js, then run this again.');
process.exit(1);
