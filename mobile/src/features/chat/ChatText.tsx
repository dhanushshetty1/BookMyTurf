import React from 'react';
import { Text, View, type StyleProp, type TextStyle } from 'react-native';
import { colors, createStyles, fonts, type } from '../../components/ui/theme';
import { useTheme } from '../../components/ui/useTheme';
import { parseChatText, type Inline } from './chatFormat';

const runs = (parts: Inline[]) => parts.map((part, i) => <Text key={i} style={part.bold ? styles.bold : undefined}>{part.text}</Text>);

/** The assistant's reply: paragraphs, "- " lists and **bold**, drawn as text only. */
export const ChatText: React.FC<{ text: string; style?: StyleProp<TextStyle> }> = ({ text, style }) => {
  useTheme();
  return (
    <View style={styles.wrap}>
      {parseChatText(text).map((block, i) => (block.kind === 'p' ? (
        <Text key={i} style={[styles.body, style]} selectable>
          {block.lines.map((line, j) => <React.Fragment key={j}>{j > 0 ? '\n' : ''}{runs(line)}</React.Fragment>)}
        </Text>
      ) : (
        <View key={i} style={styles.list}>
          {block.items.map((item, j) => (
            <View key={j} style={styles.item}>
              <Text style={[styles.body, style, styles.mark]}>{block.kind === 'ul' ? '•' : `${j + 1}.`}</Text>
              <Text style={[styles.body, style, { flex: 1 }]} selectable>{runs(item)}</Text>
            </View>
          ))}
        </View>
      )))}
    </View>
  );
};

const styles = createStyles(() => ({
  wrap: { gap: 6 },
  body: { ...type.body, color: colors.ink },
  bold: { fontFamily: fonts.bodyBold, color: colors.ink },
  list: { gap: 3 },
  item: { flexDirection: 'row', gap: 6 },
  mark: { color: colors.accent, minWidth: 14 },
}));
