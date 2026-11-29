import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Segmented, Sheet } from '../../../components/ui';
import { space, type } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { CHOOSE_OUT_BATTER, type DismissalMode, type ScoreView } from '../engine/index.ts';
import { wicketModesFor, type WicketDelivery, type WicketEntry } from '../flow';
import { useOnce } from '../hooks/useTapGuard';
import { ChoiceGrid, type ChoiceOption } from './ChoiceGrid';
import { RunChoice } from './RunChoice';

const FIELDER_LABEL: Partial<Record<DismissalMode, string>> = { caught: 'Caught by', run_out: 'Run out by', stumped: 'Wicketkeeper' };

/** OUT: how, who took it, which batter (when either could be out) and runs completed on a run out. */
export const WicketSheet: React.FC<{
  visible: boolean;
  view: ScoreView;
  fielders: ChoiceOption[];
  onClose: () => void;
  onSubmit: (entry: WicketEntry) => void;
}> = ({ visible, view, fielders, onClose, onSubmit }) => {
  useTheme();
  if (!visible) return null;
  return <WicketSheetBody view={view} fielders={fielders} onClose={onClose} onSubmit={onSubmit} />;
};

const WicketSheetBody: React.FC<{ view: ScoreView; fielders: ChoiceOption[]; onClose: () => void; onSubmit: (entry: WicketEntry) => void }> = ({ view, fielders, onClose, onSubmit }) => {
  useTheme();
  const [delivery, setDelivery] = useState<WicketDelivery>('legal');
  const [mode, setMode] = useState<DismissalMode | null>(null);
  const [fielderPid, setFielderPid] = useState<string | null>(null);
  const [outPid, setOutPid] = useState<string | null>(null);
  const [runs, setRuns] = useState(0);
  const once = useOnce();

  const modes = wicketModesFor(delivery, view);
  const info = modes.find((m) => m.id === mode) || null;
  const stumpedOffWide = delivery === 'wide' && mode === 'stumped';
  const askWhoIsOut = !!mode && !stumpedOffWide && view.batters.length === 2 && (mode === 'run_out' || CHOOSE_OUT_BATTER.has(mode));
  const askRuns = mode === 'run_out';
  const ready = !!info && (!askWhoIsOut || !!outPid);

  const changeDelivery = (next: WicketDelivery) => {
    setDelivery(next);
    // A no ball only allows a run out, so pick it; otherwise keep the mode if it is still allowed.
    const nextModes = wicketModesFor(next, view);
    setMode((cur) => (next === 'noball' ? 'run_out' : nextModes.some((m) => m.id === cur) ? cur : null));
  };

  const pickMode = (id: string) => {
    setMode(id as DismissalMode);
    setFielderPid(null);
    setOutPid(null);
    setRuns(0);
  };

  // A double tap on Confirm must not record two wickets; only a complete entry uses up the one send.
  const sendOnce = once(onSubmit);
  const submit = () => {
    if (!info || !ready) return;
    sendOnce({
      delivery,
      mode: info.id,
      fielderPid: info.needsFielder ? fielderPid : null,
      outPid: askWhoIsOut ? outPid : null,
      runs: askRuns ? runs : 0,
    });
  };

  return (
    <Sheet
      visible
      full
      onClose={onClose}
      title="Wicket"
      subtitle={view.freeHit ? 'Free hit: only run out and the non-bowling dismissals count.' : 'How was the batter out?'}
      footer={<Button title="Confirm wicket" variant="danger" onPress={submit} disabled={!ready} style={{ marginTop: space.sm }} />}
    >
      <View style={{ gap: space.lg }}>
        <Segmented
          options={[{ value: 'legal', label: 'Fair ball' }, { value: 'wide', label: 'Wide' }, { value: 'noball', label: 'No ball' }]}
          value={delivery}
          onChange={changeDelivery}
        />

        <View style={{ gap: space.sm }}>
          <Text style={type.label}>How out</Text>
          <ChoiceGrid options={modes.map((m) => ({ id: m.id, label: m.label }))} selected={mode} onPick={pickMode} />
        </View>

        {info?.needsFielder ? (
          <View style={{ gap: space.sm }}>
            <Text style={type.label}>{FIELDER_LABEL[info.id] || 'Fielder'} (optional)</Text>
            <ChoiceGrid options={fielders} selected={fielderPid} onPick={(pid) => setFielderPid((cur) => (cur === pid ? null : pid))} />
          </View>
        ) : null}

        {askWhoIsOut ? (
          <View style={{ gap: space.sm }}>
            <Text style={type.label}>Who is out</Text>
            <ChoiceGrid
              options={view.batters.map((b) => ({ id: b.pid, label: b.name, meta: b.onStrike ? 'On strike' : 'Non-striker' }))}
              selected={outPid}
              onPick={setOutPid}
            />
          </View>
        ) : null}

        {askRuns ? (
          <View style={{ gap: space.sm }}>
            <Text style={type.label}>Runs completed before the run out</Text>
            <RunChoice values={[0, 1, 2, 3]} prefix="" selected={runs} onPick={setRuns} />
          </View>
        ) : null}
      </View>
    </Sheet>
  );
};
