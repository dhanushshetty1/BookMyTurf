import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Undo2 } from 'lucide-react-native';
import { colors, fonts, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { PlayerNeed } from '../flow';
import { useSettledTap } from '../hooks/useTapGuard';
import { ChoiceGrid } from './ChoiceGrid';

/** Takes the pad's place until the next player is picked. */
export const PlayerPrompt: React.FC<{ need: PlayerNeed; onPick: (pid: string) => void; onUndo: () => void; canUndo: boolean }> = ({ need, onPick, onUndo, canUndo }) => {
  useTheme();
  // The next picker appears in the same place; a double tap must not pick from it by accident.
  const settled = useSettledTap(`${need.role}:${need.title}:${need.options.map((o) => o.id).join(',')}`);
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={type.h2}>{need.title}</Text>
          <Text style={[type.small, { marginTop: 2 }]}>{need.hint}</Text>
        </View>
        {canUndo ? (
          <Pressable onPress={onUndo} accessibilityRole="button" accessibilityLabel="Undo" hitSlop={8} style={styles.undo}>
            <Undo2 size={15} color={colors.inkSoft} />
            <Text style={styles.undoText}>Undo</Text>
          </Pressable>
        ) : null}
      </View>
      <ChoiceGrid options={need.options} onPick={settled(onPick)} />
    </View>
  );
};

const styles = createStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  undo: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  undoText: { fontFamily: fonts.condensedBlack, fontSize: 13, letterSpacing: 1, textTransform: 'uppercase', color: colors.inkSoft },
}));
