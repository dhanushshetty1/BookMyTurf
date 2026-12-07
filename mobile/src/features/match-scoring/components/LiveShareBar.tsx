import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Radio, Share2 } from 'lucide-react-native';
import { Button } from '../../../components/ui';
import { colors, fonts, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { LiveState } from '../live/syncer';

const STATUS_TEXT: Record<LiveState['status'], string> = {
  off: '',
  sharing: 'Getting a code for viewers...',
  synced: 'Viewers see every ball',
  pending: 'Sending the latest ball...',
  offline: 'Offline · viewers will catch up',
  conflict: '',
  unavailable: '',
};

/**
 * The scorer's live sharing: the code people type to watch, how up to date they are, and
 * what to do when another phone scored this match since.
 */
export const LiveShareBar: React.FC<{ state: LiveState; onShare: () => void; onLoadLatest: () => void; loadingLatest: boolean }> = ({ state, onShare, onLoadLatest, loadingLatest }) => {
  useTheme();
  if (state.status === 'off') return null;
  if (state.status === 'conflict' || state.status === 'unavailable') {
    return (
      <View style={[styles.bar, styles.problem]} accessibilityRole="alert">
        <Text style={[type.small, { color: colors.ink, flex: 1 }]}>{state.message}</Text>
        {state.status === 'conflict' ? <Button title="Load latest" small loading={loadingLatest} onPress={onLoadLatest} /> : null}
      </View>
    );
  }
  const quiet = state.status === 'offline';
  return (
    <Pressable
      onPress={state.code ? onShare : undefined}
      disabled={!state.code}
      accessibilityRole="button"
      accessibilityLabel={state.code ? `Live match code ${state.code.split('').join(' ')}. ${STATUS_TEXT[state.status]}. Share the code` : STATUS_TEXT[state.status]}
      style={({ pressed }) => [styles.bar, pressed && { backgroundColor: colors.surfaceHigh }]}
    >
      <Radio size={16} color={quiet ? colors.muted : colors.blaze} />
      <View style={{ flex: 1 }}>
        {state.code ? <Text style={styles.code}>{state.code}</Text> : null}
        <Text style={type.small} numberOfLines={1}>{STATUS_TEXT[state.status]}</Text>
      </View>
      {state.code ? <Share2 size={18} color={colors.inkSoft} /> : null}
    </Pressable>
  );
};

const styles = createStyles(() => ({
  bar: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: space.md, paddingVertical: space.sm, marginBottom: space.sm },
  problem: { borderColor: colors.warning, backgroundColor: colors.warningBg },
  code: { fontFamily: fonts.display, fontSize: 18, letterSpacing: 3, color: colors.ink },
}));
