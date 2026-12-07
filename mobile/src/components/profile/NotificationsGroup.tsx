import React from 'react';
import { Bell } from 'lucide-react-native';
import { useAppSelector } from '../../store';
import { openNotificationChoice, useNotificationStatus } from '../../lib/pushNotifications';
import { Group, MenuRow } from './ProfileParts';

const DETAIL = { on: 'On', off: 'Off', ask: 'Turn on' } as const;

/**
 * Profile setting for notifications (booking updates, and game reminders for players). "Turn
 * on" asks once; after that, and to turn them off, it opens the phone's settings.
 */
export const NotificationsGroup: React.FC<{ owner?: boolean }> = ({ owner }) => {
  const userId = useAppSelector((s) => s.auth.user?.id);
  const [status, refresh] = useNotificationStatus();
  if (!status || status === 'unsupported') return null;
  return (
    <Group title="Notifications">
      <MenuRow
        first
        icon={Bell}
        label={owner ? 'New bookings' : 'Booking updates and reminders'}
        detail={DETAIL[status]}
        onPress={() => { void openNotificationChoice(userId).then(refresh); }}
      />
    </Group>
  );
};
