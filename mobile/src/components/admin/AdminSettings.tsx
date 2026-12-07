import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Plus, RotateCcw, Trash2 } from 'lucide-react-native';
import { Alert, Badge, Button, Card, ConfirmDialog, IconButton, Input, Loader, Select, ToggleRow } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { readSetting, settingDraft, versionText } from '../../utils/appVersion';
import { offerService, type RefundPolicy } from '../../services/offers';
import { refundStepsProblem } from '../../utils/offers';
import { useAction, useAdmin } from './shared';

interface PlatformSetting {
  key: string; label: string; help: string; unit: string; min: number; max: number; step: number;
  value: number; defaultValue: number; isDefault: boolean;
  /** On/off, saved as 1 or 0. */
  toggle?: boolean;
  /** One of a list (e.g. the assistant's model), saved as the index of the choice. */
  choices?: string[];
  /** An app version saved as one number ("1.2.3" is 10203); 0 is off. */
  version?: boolean;
}

const show = (s: PlatformSetting, value: number) => {
  if (s.toggle) return value ? 'On' : 'Off';
  if (s.choices) return s.choices[value] ?? String(value);
  if (s.version) return value ? versionText(value) : 'Off';
  if (s.unit === 'Rs') return `Rs ${value.toLocaleString('en-IN')}`;
  return `${value}${s.unit === '%' ? '%' : ` ${s.unit}`}`;
};

/** Platform rules: the super admin edits them, staff admins read them. Nothing saves until confirmed. */
export function AdminSettings() {
  useTheme();
  const { isSuper, reloadKey } = useAdmin();
  const [settings, setSettings] = useState<PlatformSetting[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState('');
  const [reviewing, setReviewing] = useState<Record<string, number | null> | null>(null);
  const { busy, error, setError, run } = useAction();

  const load = useCallback(async () => {
    try {
      const list: PlatformSetting[] = await adminService.settings();
      setSettings(list);
      setDraft(Object.fromEntries(list.map((s) => [s.key, settingDraft(s)])));
      setLoadError('');
    } catch (err) { setLoadError(apiErrorMessage(err, 'Could not load the platform settings.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  if (!settings) {
    return loadError
      ? <Card><Alert message={loadError} style={{ marginBottom: space.md }} /><Button title="Try again" variant="secondary" onPress={() => void load()} /></Card>
      : <Loader />;
  }

  const problems: Record<string, string> = {};
  const changes: Record<string, number> = {};
  for (const s of settings) {
    const read = readSetting(draft[s.key] ?? '', s);
    if (read.problem !== undefined) problems[s.key] = read.problem;
    else if (read.value !== s.value) changes[s.key] = read.value;
  }
  const changedCount = Object.keys(changes).length;
  const valid = Object.keys(problems).length === 0;

  return (
    <View style={{ gap: space.md }}>
      {settings.map((s) => (
        <Card key={s.key}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
            <Text style={[type.h3, { flex: 1 }]}>{s.label}</Text>
            <Badge label={s.isDefault ? 'DEFAULT' : 'CHANGED'} tone={s.isDefault ? 'neutral' : 'info'} />
          </View>
          <Text style={[type.small, { marginTop: 4, marginBottom: space.md }]}>{s.help}</Text>
          {s.toggle ? (
            <ToggleRow
              label={draft[s.key] === '1' ? 'On' : 'Off'}
              description={`Default ${show(s, s.defaultValue)}`}
              value={draft[s.key] === '1'}
              onChange={(on) => setDraft({ ...draft, [s.key]: on ? '1' : '0' })}
              disabled={!isSuper || busy}
            />
          ) : s.choices ? (
            <Select
              label={`Default ${show(s, s.defaultValue)}`}
              value={draft[s.key] ?? ''}
              options={s.choices.map((label, index) => ({ value: String(index), label }))}
              onChange={(v) => setDraft({ ...draft, [s.key]: v })}
              disabled={!isSuper || busy}
            />
          ) : (
            <Input
              label={`Value (${s.unit})`}
              value={draft[s.key] ?? ''}
              onChangeText={(v) => setDraft({ ...draft, [s.key]: v })}
              keyboardType={s.version ? 'numbers-and-punctuation' : 'decimal-pad'}
              placeholder={s.version ? 'Off' : undefined}
              editable={isSuper && !busy}
              hint={problems[s.key] ? undefined : `Default ${show(s, s.defaultValue)} · ${s.version ? 'like 1.2.0, empty for off' : `allowed ${s.min}–${s.max}`}`}
              containerStyle={{ marginBottom: 0 }}
            />
          )}
          {problems[s.key] ? <Text style={[type.small, { color: colors.danger }]}>{problems[s.key]}</Text> : null}
          {isSuper && !s.isDefault ? <Button title="Back to default" icon={RotateCcw} small variant="secondary" onPress={() => { setError(''); setReviewing({ [s.key]: null }); }} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
        </Card>
      ))}
      {isSuper ? (
        <View style={{ gap: space.sm }}>
          <Button title={changedCount ? `Review ${changedCount} change${changedCount === 1 ? '' : 's'}` : 'No changes'} disabled={!changedCount || !valid} onPress={() => { setError(''); setReviewing(changes); }} />
          {changedCount ? <Button title="Undo changes" variant="secondary" onPress={() => setDraft(Object.fromEntries(settings.map((s) => [s.key, settingDraft(s)])))} /> : null}
          <Text style={[type.small, { textAlign: 'center' }]}>Every change is recorded in the activity log.</Text>
        </View>
      ) : <Text style={type.small}>Only the super admin can change these.</Text>}

      <RefundSteps />

      <ConfirmDialog
        visible={Boolean(reviewing)}
        title="Change platform rules?"
        message={reviewing ? `${Object.entries(reviewing).map(([key, value]) => {
          const s = settings.find((x) => x.key === key)!;
          return `${s.label}: ${show(s, s.value)} → ${show(s, value ?? s.defaultValue)}${value === null ? ' (default)' : ''}`;
        }).join('\n')}\n\nApplies to every venue and player within a minute. Bookings and payments already made keep their old terms.` : ''}
        confirmLabel="Save changes"
        busy={busy}
        error={error}
        onCancel={() => setReviewing(null)}
        onConfirm={async () => {
          const result = await run(() => adminService.updateSettings(reviewing || {}), 'Platform rules saved.', 'Could not save the settings.');
          if (result) {
            setReviewing(null);
            setSettings(result);
            setDraft(Object.fromEntries((result as PlatformSetting[]).map((s) => [s.key, settingDraft(s)])));
          }
        }}
      />
    </View>
  );
}

type StepDraft = { hoursBefore: string; percent: string };

/**
 * Player cancellation refunds as steps: "cancel 24+ hours before: 100%, 6+ hours: 50%". Owners and
 * admins cancelling always refund in full. No steps: a full refund until the cancel cutoff. Same as the website.
 */
function RefundSteps() {
  useTheme();
  const { isSuper, reloadKey } = useAdmin();
  const [policy, setPolicy] = useState<RefundPolicy | null>(null);
  const [draft, setDraft] = useState<StepDraft[]>([]);
  const [loadError, setLoadError] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const { busy, error, setError, run } = useAction();

  const show = (p: RefundPolicy) => { setPolicy(p); setDraft(p.steps.map((s) => ({ hoursBefore: String(s.hoursBefore), percent: String(s.percent) }))); };
  const load = useCallback(async () => {
    try { show(await offerService.refundPolicy()); setLoadError(''); }
    catch (err) { setLoadError(apiErrorMessage(err, 'Could not load the refund steps.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  if (!policy) return loadError ? <Alert message={loadError} /> : null;

  const problem = refundStepsProblem(draft);
  const steps = draft.map((s) => ({ hoursBefore: Number(s.hoursBefore), percent: Number(s.percent) })).sort((a, b) => b.hoursBefore - a.hoursBefore);
  const changed = JSON.stringify(steps) !== JSON.stringify(policy.steps);
  const setRow = (i: number, patch: Partial<StepDraft>) => setDraft((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
        <Text style={[type.h3, { flex: 1 }]}>Refunds when players cancel</Text>
        <Badge label={policy.steps.length ? 'CHANGED' : 'DEFAULT'} tone={policy.steps.length ? 'info' : 'neutral'} />
      </View>
      <Text style={[type.small, { marginTop: 4, marginBottom: space.md }]}>How much a player gets back depends on how early they cancel. Later than every step: no refund. No steps: a full refund until the cancel cutoff. When an owner or admin cancels, the player always gets everything back.</Text>
      {draft.map((row, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <Input label="Hours before" value={row.hoursBefore} onChangeText={(v) => setRow(i, { hoursBefore: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" editable={isSuper && !busy} containerStyle={{ flex: 1 }} />
          <Input label="Refund %" value={row.percent} onChangeText={(v) => setRow(i, { percent: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" editable={isSuper && !busy} containerStyle={{ flex: 1 }} />
          {isSuper ? <View style={{ marginBottom: space.md }}><IconButton icon={Trash2} label={`Remove step ${i + 1}`} onPress={() => setDraft((rows) => rows.filter((_, j) => j !== i))} size={46} /></View> : null}
        </View>
      ))}
      {isSuper && draft.length < 6 ? (
        <Button title="Add a step" icon={Plus} small variant="secondary" disabled={busy} onPress={() => setDraft((rows) => [...rows, { hoursBefore: rows.length ? '0' : '24', percent: rows.length ? '0' : '100' }])} style={{ alignSelf: 'flex-start' }} />
      ) : null}
      {problem ? <Text style={[type.small, { color: colors.danger, marginTop: space.sm }]}>{problem}</Text> : null}
      <Text style={[type.label, { marginTop: space.md }]}>Players read now</Text>
      {policy.preview.map((line) => <Text key={line} style={type.small}>• {line}</Text>)}
      {isSuper ? (
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Button title="Review refund steps" disabled={!changed || Boolean(problem)} onPress={() => { setError(''); setReviewing(true); }} />
          {changed ? <Button title="Undo changes" variant="secondary" onPress={() => show(policy)} /> : null}
        </View>
      ) : null}
      <ConfirmDialog
        visible={reviewing}
        title="Change refund steps?"
        message={`${steps.length
          ? `${steps.map((s) => `Cancel ${s.hoursBefore} hours or more before: ${s.percent}% back`).join('\n')}\nLater than that: no refund`
          : 'No steps: full refund until the cancel cutoff'}\n\nApplies to cancellations from now on, at every venue. Players see it at checkout.`}
        confirmLabel="Save refund steps"
        busy={busy}
        error={error}
        onCancel={() => setReviewing(false)}
        onConfirm={async () => {
          const saved = await run(() => offerService.saveRefundPolicy(steps), 'Refund steps saved.', 'Could not save the refund steps.');
          if (saved) { show(saved); setReviewing(false); }
        }}
      />
    </Card>
  );
}
