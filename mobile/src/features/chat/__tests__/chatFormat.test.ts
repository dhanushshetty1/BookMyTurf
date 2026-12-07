import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { parseChatText } from '../chatFormat.ts';
import { aiAvailable, cardAction, CHAT_TEXT } from '../chatLabels.ts';

describe('assistant text', () => {
  test('paragraphs, bold runs and lists', () => {
    const blocks = parseChatText('Free at **Green Field** tomorrow:\n- 7:00 PM – Rs 1,200\n- 8:00 PM\n\nTap below.');
    assert.equal(blocks.length, 3);
    assert.deepEqual(blocks[0], { kind: 'p', lines: [[{ text: 'Free at ', bold: false }, { text: 'Green Field', bold: true }, { text: ' tomorrow:', bold: false }]] });
    assert.equal(blocks[1].kind, 'ul');
    assert.equal(blocks[1].kind === 'ul' && blocks[1].items.length, 2);
    assert.deepEqual(blocks[2], { kind: 'p', lines: [[{ text: 'Tap below.', bold: false }]] });
  });

  test('numbered lists, and markup is just text', () => {
    const blocks = parseChatText('1. Open Bookings\n2) Tap Cancel\n<b>not html</b>');
    assert.equal(blocks[0].kind, 'ol');
    assert.deepEqual(blocks[1], { kind: 'p', lines: [[{ text: '<b>not html</b>', bold: false }]] });
  });

  test('a lone ** is left as written', () => {
    assert.deepEqual(parseChatText('2 ** 3'), [{ kind: 'p', lines: [[{ text: '2 ** 3', bold: false }]] }]);
  });
});

describe('assistant wording', () => {
  test('the app and the website use the same words', () => {
    const body = (file: string) => fs.readFileSync(file, 'utf8').split('\n').slice(1).join('\n');
    const here = path.dirname(new URL(import.meta.url).pathname);
    const web = path.resolve(here, '../../../../../client/src/features/chat/chatLabels.ts');
    assert.equal(body(path.resolve(here, '../chatLabels.ts')), body(web), 'keep mobile and client chatLabels.ts the same');
  });

  test('button labels', () => {
    assert.equal(cardAction({ kind: 'MY_BOOKINGS', title: '', subtitle: null, params: {} }), 'My bookings');
    assert.equal(cardAction({ kind: 'MY_BOOKINGS', title: '', subtitle: null, params: { bookingId: 'x' } }), 'Open booking');
    assert.equal(CHAT_TEXT.remaining(1), '1 typed question left today');
  });

  test('typed questions reach the AI only while it is on and some are left', () => {
    const status = { enabled: true, remainingToday: 2, dailyLimit: 20, maxInputChars: 1000 };
    assert.equal(aiAvailable(status), true);
    assert.equal(aiAvailable({ ...status, remainingToday: 0 }), false);
    assert.equal(aiAvailable({ ...status, enabled: false }), false);
    assert.equal(aiAvailable(null), false);
  });
});
