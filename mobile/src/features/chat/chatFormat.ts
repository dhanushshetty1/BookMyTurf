// The assistant writes plain text with **bold** and "- " lists. This splits it into paragraphs and
// lists with bold runs, for the chat screen to draw as Text (never as markup). Same rules as the
// website's ChatText (client/src/features/chat/ChatText.tsx).

export type Inline = { text: string; bold: boolean };
export type Block = { kind: 'p'; lines: Inline[][] } | { kind: 'ul' | 'ol'; items: Inline[][] };

const BULLET = /^\s*[-•*]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

const inline = (line: string): Inline[] => line
  .split(/(\*\*[^*\n]+\*\*)/g)
  .filter(Boolean)
  .map((part) => (part.length > 4 && part.startsWith('**') && part.endsWith('**') ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));

export const parseChatText = (text: string): Block[] => {
  const blocks: Block[] = [];
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trimEnd();
    const last = blocks[blocks.length - 1];
    const kind = BULLET.test(line) ? 'ul' : NUMBERED.test(line) ? 'ol' : null;
    if (!line.trim()) { blocks.push({ kind: 'p', lines: [] }); continue; }
    if (kind) {
      const item = inline(line.replace(kind === 'ul' ? BULLET : NUMBERED, ''));
      if (last && last.kind === kind) last.items.push(item);
      else blocks.push({ kind, items: [item] });
      continue;
    }
    if (last && last.kind === 'p' && last.lines.length) last.lines.push(inline(line));
    else blocks.push({ kind: 'p', lines: [inline(line)] });
  }
  return blocks.filter((b) => (b.kind === 'p' ? b.lines.length > 0 : b.items.length > 0));
};
