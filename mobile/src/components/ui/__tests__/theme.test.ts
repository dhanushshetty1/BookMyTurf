import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyScheme, colors, createStyles, currentScheme, glow, palettes, subscribeScheme, themed, type } from '../theme.ts';

test('both palettes define the same colours', () => {
  assert.deepEqual(Object.keys(palettes.light).sort(), Object.keys(palettes.dark).sort());
});

test('lime stays a fill in light; text and icons use the readable accent', () => {
  assert.equal(palettes.light.primary, '#C6FF3D');
  assert.equal(palettes.light.accent, '#0F6B3A');
  assert.equal(palettes.dark.accent, palettes.dark.primary);
});

test('switching scheme repaints colours, text styles and shadows in place, and notifies', () => {
  applyScheme('dark');
  let calls = 0;
  const stop = subscribeScheme(() => { calls += 1; });
  applyScheme('light');
  assert.equal(currentScheme(), 'light');
  assert.equal(colors.bg, '#F4F7F2');
  assert.equal(type.body.color, palettes.light.inkSoft);
  assert.equal(type.eyebrow.color, palettes.light.accent);
  assert.equal(glow.shadowColor, '#1B8A4B');
  applyScheme('light'); // no change, no notification
  applyScheme('dark');
  assert.equal(colors.bg, '#06140E');
  assert.equal(calls, 2);
  stop();
});

test('createStyles and themed build once per scheme and follow the switch', () => {
  applyScheme('dark');
  let builds = 0;
  const styles = createStyles(() => { builds += 1; return { card: { backgroundColor: colors.surface } }; });
  const table = themed(() => ({ six: { bg: colors.primary, fg: colors.accent } }));
  assert.equal(styles.card.backgroundColor, palettes.dark.surface);
  assert.equal(styles.card.backgroundColor, palettes.dark.surface);
  assert.equal(builds, 1);
  applyScheme('light');
  assert.equal(styles.card.backgroundColor, '#FFFFFF');
  assert.equal(table.six.fg, '#0F6B3A');
  applyScheme('dark');
  assert.equal(styles.card.backgroundColor, palettes.dark.surface);
  assert.equal(builds, 2); // dark sheet reused
  assert.deepEqual(Object.keys(styles), ['card']);
});

test('switching theme never edits a style object a component may hold (React Native freezes them)', () => {
  applyScheme('dark');
  Object.freeze(glow);
  Object.freeze(type.body);
  assert.doesNotThrow(() => applyScheme('light'));
  assert.equal(glow.shadowColor, '#1B8A4B');
  assert.equal(type.body.color, palettes.light.inkSoft);
  applyScheme('dark');
});
