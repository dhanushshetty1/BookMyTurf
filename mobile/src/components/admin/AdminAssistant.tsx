import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { CircleCheck } from 'lucide-react-native';
import { Alert, Badge, Button, Card, Loader, StatTile } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { rupees } from '../../utils/format';
import { useAdmin } from './shared';

interface AssistantOverview {
  status: { enabled: boolean; configured: boolean; model: string; messagesPerPersonPerDay: number; dailyBudgetRs: number; usdToInr: number };
  today: { people: number; chats: number; messages: number; answered: number; failed: number; spendRs: number; avgReplySeconds: number | null };
  last7Days: { messages: number; spendRs: number; helpful: number; notHelpful: number };
  notHelpful: { id: string; at: string; role: string; question: string; answer: string; lookups: string[] }[];
}

const when = (iso: string) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(iso));

/** The assistant (super admin): on or off, today's use and estimated cost, answers marked not helpful. Same as the website. */
export function AdminAssistant() {
  useTheme();
  const { reloadKey, go } = useAdmin();
  const [data, setData] = useState<AssistantOverview | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try { setData(await adminService.assistant()); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load the assistant numbers.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  if (!data) {
    return error
      ? <Card><Alert message={error} style={{ marginBottom: space.md }} /><Button title="Try again" variant="secondary" onPress={() => void load()} /></Card>
      : <Loader />;
  }
  const { status, today, last7Days, notHelpful } = data;
  const state = !status.configured ? { label: 'NOT SET UP', tone: 'danger' as const } : status.enabled ? { label: 'ON', tone: 'success' as const } : { label: 'OFF', tone: 'neutral' as const };

  return (
    <View style={{ gap: space.md }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm }}>
          <Text style={[type.h3, { flex: 1 }]}>Assistant</Text>
          <Badge label={state.label} tone={state.tone} />
        </View>
        <Text style={[type.small, { marginTop: 4 }]}>
          {status.model} · {status.messagesPerPersonPerDay} messages per person per day.
          {!status.configured ? ' Add ANTHROPIC_API_KEY on the server to switch it on.' : ''}
          {' '}It looks up live data for the person asking and never books, cancels or changes anything.
        </Text>
        <Button title="Assistant settings" small variant="secondary" onPress={() => go('settings')} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
      </Card>

      <Text style={type.label}>Today</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <StatTile label="Messages" value={today.messages.toLocaleString('en-IN')} accent style={{ flexBasis: '47%', flexGrow: 1 }} />
        <StatTile label="Est. cost" value={rupees(today.spendRs)} style={{ flexBasis: '47%', flexGrow: 1 }} />
        <StatTile label="Failed" value={today.failed.toLocaleString('en-IN')} style={{ flexBasis: '47%', flexGrow: 1 }} />
        <StatTile label="Avg reply" value={today.avgReplySeconds === null ? '—' : `${today.avgReplySeconds}s`} style={{ flexBasis: '47%', flexGrow: 1 }} />
      </View>
      <Text style={type.small}>
        {today.people} {today.people === 1 ? 'person' : 'people'} · {today.chats} new chat{today.chats === 1 ? '' : 's'} · {status.dailyBudgetRs ? `limit ${rupees(status.dailyBudgetRs)} a day` : 'no daily limit'}
      </Text>

      <Text style={type.label}>Last 7 days</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <StatTile label="Messages" value={last7Days.messages.toLocaleString('en-IN')} style={{ flexBasis: '47%', flexGrow: 1 }} />
        <StatTile label="Est. cost" value={rupees(last7Days.spendRs)} style={{ flexBasis: '47%', flexGrow: 1 }} />
        <StatTile label="Helpful" value={last7Days.helpful.toLocaleString('en-IN')} style={{ flexBasis: '47%', flexGrow: 1 }} />
        <StatTile label="Not helpful" value={last7Days.notHelpful.toLocaleString('en-IN')} style={{ flexBasis: '47%', flexGrow: 1 }} />
      </View>

      <Card>
        <Text style={type.h3}>Answers marked not helpful</Text>
        <Text style={[type.small, { marginTop: 4, marginBottom: space.md }]}>Use these to fix the help articles and lookups. Who asked is not shown.</Text>
        {notHelpful.length === 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <CircleCheck size={16} color={colors.accent} />
            <Text style={type.body}>None yet.</Text>
          </View>
        ) : notHelpful.map((f, i) => (
          <View key={f.id} style={{ paddingVertical: space.md, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, gap: 4 }}>
            <Text style={type.small}>{when(f.at)} · {f.role}{f.lookups.length ? ` · looked up: ${f.lookups.join(', ')}` : ''}</Text>
            <Text style={type.body}><Text style={{ color: colors.ink }}>Q: </Text>{f.question || '—'}</Text>
            <Text style={type.body}><Text style={{ color: colors.ink }}>A: </Text>{f.answer}</Text>
          </View>
        ))}
      </Card>
    </View>
  );
}
