import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Badge, FadeIn } from '../../../components/ui';
import { colors, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { ScoreView } from '../engine/index.ts';
import { creaseSlots } from '../flow';
import { StatHeader, StatRow } from './StatTable';

const StrikeMark = () => {
  useTheme();
  return (
    // Fades in on the batter who now has the strike.
    <FadeIn distance={0} duration={180}><View style={styles.strike} accessibilityLabel="On strike" /></FadeIn>
  );
};

/**
 * Score tab: the batters at the crease and the bowler. Batters keep their rows as the
 * strike changes (the lime dot moves instead), and their figures roll as they score.
 */
export const CreasePanel: React.FC<{ view: ScoreView }> = ({ view }) => {
  useTheme();
  const pids = view.batters.map((b) => b.pid);
  const [slots, setSlots] = useState(() => creaseSlots([], pids));
  const next = creaseSlots(slots, pids);
  if (next.length !== slots.length || next.some((pid, i) => pid !== slots[i])) setSlots(next);
  const batters = next.flatMap((pid) => view.batters.filter((b) => b.pid === pid));

  return (
    <View style={styles.card}>
      <StatHeader title="Batter" columns={['R', 'B', '4s', '6s', 'SR']} />
      {batters.length ? batters.map((b) => (
        <StatRow
          key={b.pid}
          name={b.name}
          highlight={b.onStrike}
          rolling
          marker={<>
            {b.onStrike ? <StrikeMark /> : null}
            {b.lastMan ? <Badge label="Last man" tone="warning" /> : null}
          </>}
          values={[b.runs, b.balls, b.fours, b.sixes, b.sr]}
        />
      )) : <Text style={[type.small, styles.placeholder]}>Batters not picked yet.</Text>}

      <StatHeader title="Bowler" columns={['O', 'R', 'W', 'Econ']} style={{ marginTop: space.lg }} />
      {view.bowler ? (
        <StatRow key={view.bowler.pid} name={view.bowler.name} highlight rolling values={[view.bowler.overs, view.bowler.runs, view.bowler.wickets, view.bowler.economy]} strong={2} />
      ) : <Text style={[type.small, styles.placeholder]}>Bowler not picked yet.</Text>}
    </View>
  );
};

const styles = createStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.lg },
  placeholder: { paddingVertical: space.md },
  strike: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
}));
