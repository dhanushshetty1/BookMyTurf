import React, { useRef, useState, type ComponentRef } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Plus, Users, X } from 'lucide-react-native';
import { Card, IconButton, Input } from '../../../components/ui';
import { colors, fonts, radius, SLANT, space, type, createStyles, currentScheme } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { playerNameProblem, type TeamInput } from '../setup';
import { MAX_PLAYERS, PLAYER_NAME_MAX, TEAM_NAME_MAX } from '../teams';

/**
 * One side at setup: its name and players. Names are typed one after another; return
 * adds the player and keeps the keyboard up for the next.
 */
export const TeamEditor: React.FC<{
  tag: string;
  team: TeamInput;
  /** Every other name already in the match, to stop duplicates. */
  takenNames: string[];
  onChange: (team: TeamInput) => void;
}> = ({ tag, team, takenNames, onChange }) => {
  useTheme();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const full = team.players.length >= MAX_PLAYERS;

  const add = () => {
    const problem = full ? `A team can have at most ${MAX_PLAYERS} players.` : playerNameProblem(draft, [...takenNames, ...team.players]);
    if (problem) { setError(draft.trim() || full ? problem : ''); return; }
    onChange({ ...team, players: [...team.players, draft.replace(/\s+/g, ' ').trim()] });
    setDraft('');
    setError('');
    inputRef.current?.focus();
  };

  const remove = (index: number) => onChange({ ...team, players: team.players.filter((_, i) => i !== index) });

  return (
    <Card style={{ gap: space.md }}>
      <View style={styles.head}>
        <View style={styles.tag}><Text style={styles.tagText}>{tag}</Text></View>
        <Text style={[type.label, { flex: 1 }]}>{team.players.length} player{team.players.length === 1 ? '' : 's'}</Text>
      </View>
      <Input
        label="Team name"
        icon={Users}
        value={team.name}
        onChangeText={(name) => onChange({ ...team, name })}
        maxLength={TEAM_NAME_MAX}
        autoCapitalize="words"
        containerStyle={{ marginBottom: 0 }}
      />

      {team.players.length ? (
        <View style={styles.list}>
          {team.players.map((name, i) => (
            <View key={`${name}-${i}`} style={[styles.player, i === team.players.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.index}>{i + 1}</Text>
              <Text style={styles.name} numberOfLines={1}>{name}</Text>
              <Pressable onPress={() => remove(i)} accessibilityRole="button" accessibilityLabel={`Remove ${name}`} hitSlop={10} style={styles.remove}>
                <X size={16} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.addRow}>
        <View style={{ flex: 1 }}>
          <TextInput
            ref={inputRef}
            value={draft}
            onChangeText={(t) => { setDraft(t); if (error) setError(''); }}
            onSubmitEditing={add}
            submitBehavior="submit"
            returnKeyType="next"
            placeholder={full ? 'Team is full' : `Add player ${team.players.length + 1}`}
            placeholderTextColor="#5F7A6E"
            selectionColor={colors.accent}
            keyboardAppearance={currentScheme()}
            autoCapitalize="words"
            maxLength={PLAYER_NAME_MAX}
            editable={!full}
            style={styles.addInput}
            accessibilityLabel={`Add a player to ${team.name || 'this team'}`}
          />
        </View>
        <IconButton icon={Plus} label="Add player" onPress={add} disabled={full || !draft.trim()} bg={colors.primary} color={colors.onAccent} size={46} />
      </View>
      {error ? <Text style={[type.small, { color: colors.danger, marginTop: -4 }]}>{error}</Text> : null}
    </Card>
  );
};

const styles = createStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  tag: { paddingHorizontal: 12, paddingVertical: 3, backgroundColor: colors.primary, transform: [{ skewX: SLANT }], borderRadius: 3 },
  tagText: { fontFamily: fonts.condensedBlack, fontSize: 13, letterSpacing: 1.2, color: colors.onAccent, textTransform: 'uppercase' },
  list: { borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  player: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: space.md, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surfaceHigh },
  index: { fontFamily: fonts.display, fontSize: 15, color: colors.muted, width: 20, textAlign: 'center' },
  name: { flex: 1, fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  remove: { padding: 2 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  addInput: { minHeight: 46, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, borderStyle: 'dashed', paddingHorizontal: space.md, fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink },
}));
