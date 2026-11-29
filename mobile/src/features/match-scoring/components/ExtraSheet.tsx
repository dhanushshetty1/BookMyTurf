import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Segmented, Sheet } from '../../../components/ui';
import { space, type } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import type { NbRuns } from '../engine/index.ts';
import { EXTRA_RUNS, type ExtraEntry, type ExtraKind } from '../flow';
import { useOnce } from '../hooks/useTapGuard';
import { ChoiceGrid, type ChoiceOption } from './ChoiceGrid';
import { RunChoice } from './RunChoice';

const COPY: Record<ExtraKind, { title: string; hint: string; runsLabel: string }> = {
  wide: { title: 'Wide', hint: '1 extra to the batting side, plus any runs they ran. The ball is bowled again.', runsLabel: 'Runs ran' },
  noball: { title: 'No ball', hint: '1 extra, plus the runs scored. The next ball is a free hit.', runsLabel: 'Runs scored' },
  bye: { title: 'Byes', hint: 'Runs taken without the bat (byes or leg byes). A legal ball.', runsLabel: 'Runs taken' },
  drop: { title: 'Dropped catch', hint: 'A legal ball. Pick who dropped it, then the runs taken.', runsLabel: 'Runs taken' },
};

/** Records a wide, no ball, byes or dropped catch. Picking the runs records the ball. */
export const ExtraSheet: React.FC<{
  kind: ExtraKind | null;
  fielders: ChoiceOption[];
  onClose: () => void;
  onSubmit: (entry: ExtraEntry) => void;
}> = ({ kind, fielders, onClose, onSubmit }) => {
  useTheme();
  // Remount per kind so choices never carry over from the last extra.
  if (!kind) return null;
  return <ExtraSheetBody key={kind} kind={kind} fielders={fielders} onClose={onClose} onSubmit={onSubmit} />;
};

const ExtraSheetBody: React.FC<{ kind: ExtraKind; fielders: ChoiceOption[]; onClose: () => void; onSubmit: (entry: ExtraEntry) => void }> = ({ kind, fielders, onClose, onSubmit }) => {
  useTheme();
  const [nbRuns, setNbRuns] = useState<NbRuns>('bat');
  const [fielderPid, setFielderPid] = useState<string | null>(null);
  const copy = COPY[kind];

  const once = useOnce();
  // Picking the runs records the ball, so a double tap must not record it twice.
  const submit = once((runs: number) => {
    if (kind === 'wide') onSubmit({ kind, runs });
    else if (kind === 'noball') onSubmit({ kind, runs, nbRuns });
    else if (kind === 'bye') onSubmit({ kind, runs });
    else onSubmit({ kind, runs, fielderPid });
  });

  return (
    <Sheet visible onClose={onClose} title={copy.title} subtitle={copy.hint}>
      <View style={{ gap: space.lg }}>
        {kind === 'noball' ? (
          <Segmented
            options={[{ value: 'bat', label: 'Off the bat' }, { value: 'bye', label: 'Byes' }]}
            value={nbRuns}
            onChange={setNbRuns}
          />
        ) : null}
        {kind === 'drop' ? (
          <View style={{ gap: space.sm }}>
            <Text style={type.label}>Dropped by</Text>
            <ChoiceGrid options={fielders} selected={fielderPid} onPick={(pid) => setFielderPid((cur) => (cur === pid ? null : pid))} />
          </View>
        ) : null}
        <View style={{ gap: space.sm }}>
          <Text style={type.label}>{copy.runsLabel}</Text>
          <RunChoice values={EXTRA_RUNS[kind]} onPick={submit} />
        </View>
      </View>
    </Sheet>
  );
};
