import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import { Alert, Badge, Button, Card, ConfirmDialog, Input, Loader } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { settingProblem } from '../../utils/adminLabels';
import { useAction, useAdmin } from './shared';

interface PlatformSetting {
  key: string; label: string; help: string; unit: string; min: number; max: number; step: number;
  value: number; defaultValue: number; isDefault: boolean;
}

const show = (s: PlatformSetting, value: number) => `${value}${s.unit === '%' ? '%' : ` ${s.unit}`}`;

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
      setDraft(Object.fromEntries(list.map((s) => [s.key, String(s.value)])));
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
    const raw = draft[s.key] ?? '';
    const problem = settingProblem(raw, s);
    if (problem) problems[s.key] = problem;
    else if (Number(raw) !== s.value) changes[s.key] = Number(raw);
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
          <Input
            label={`Value (${s.unit})`}
            value={draft[s.key] ?? ''}
            onChangeText={(v) => setDraft({ ...draft, [s.key]: v })}
            keyboardType="decimal-pad"
            editable={isSuper && !busy}
            hint={problems[s.key] ? undefined : `Default ${show(s, s.defaultValue)} · allowed ${s.min}–${s.max}`}
            containerStyle={{ marginBottom: 0 }}
          />
          {problems[s.key] ? <Text style={[type.small, { color: colors.danger }]}>{problems[s.key]}</Text> : null}
          {isSuper && !s.isDefault ? <Button title="Back to default" icon={RotateCcw} small variant="secondary" onPress={() => { setError(''); setReviewing({ [s.key]: null }); }} style={{ alignSelf: 'flex-start', marginTop: space.sm }} /> : null}
        </Card>
      ))}
      {isSuper ? (
        <View style={{ gap: space.sm }}>
          <Button title={changedCount ? `Review ${changedCount} change${changedCount === 1 ? '' : 's'}` : 'No changes'} disabled={!changedCount || !valid} onPress={() => { setError(''); setReviewing(changes); }} />
          {changedCount ? <Button title="Undo changes" variant="secondary" onPress={() => setDraft(Object.fromEntries(settings.map((s) => [s.key, String(s.value)])))} /> : null}
          <Text style={[type.small, { textAlign: 'center' }]}>Every change is recorded in the activity log.</Text>
        </View>
      ) : <Text style={type.small}>Only the super admin can change these.</Text>}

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
            setDraft(Object.fromEntries((result as PlatformSetting[]).map((s) => [s.key, String(s.value)])));
          }
        }}
      />
    </View>
  );
}
