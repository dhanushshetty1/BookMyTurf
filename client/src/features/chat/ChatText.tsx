import React from 'react';

// The assistant writes plain text with **bold** and "- " lists. This turns that into elements
// without ever treating it as HTML (React escapes every string), so a reply cannot inject markup.

type Inline = { text: string; bold: boolean };
type Block = { kind: 'p'; lines: Inline[][] } | { kind: 'ul' | 'ol'; items: Inline[][] };

const BULLET = /^\s*[-•*]\s+/;
const NUMBERED = /^\s*\d+[.)]\s+/;

const inline = (line: string): Inline[] => line
  .split(/(\*\*[^*\n]+\*\*)/g)
  .filter(Boolean)
  .map((part) => (part.length > 4 && part.startsWith('**') && part.endsWith('**') ? { text: part.slice(2, -2), bold: true } : { text: part, bold: false }));

/** Paragraphs and lists from the assistant's text. Same rules as the app's copy. */
const parseChatText = (text: string): Block[] => {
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

const renderInline = (parts: Inline[]) => parts.map((part, i) => (part.bold ? <strong key={i}>{part.text}</strong> : <React.Fragment key={i}>{part.text}</React.Fragment>));

export const ChatText: React.FC<{ text: string; className?: string }> = ({ text, className }) => (
  <div className={className}>
    {parseChatText(text).map((block, i) => {
      if (block.kind === 'p') {
        return <p key={i}>{block.lines.map((line, j) => <React.Fragment key={j}>{j > 0 && <br />}{renderInline(line)}</React.Fragment>)}</p>;
      }
      const List = block.kind;
      return <List key={i}>{block.items.map((item, j) => <li key={j}>{renderInline(item)}</li>)}</List>;
    })}
  </div>
);
