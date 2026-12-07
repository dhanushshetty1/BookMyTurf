/**
 * "You're live" (mobile/design/gate-and-account-moments, round 5): shows once, on the owner's
 * console, when a new venue first has courts players can book (utils/accountMoments venueLive).
 * Says how many courts take bookings and the first slot, and offers the booking link. The app shows
 * the same screen (mobile/src/components/owner/VenueLiveMoment.tsx).
 */
import { useState } from 'react';
import { Copy, Eye, Radio, Share2 } from 'lucide-react';
import { MomentScreen } from '../../../../components/booking/moments/MomentScreen';
import styles from '../../../../components/booking/moments/Moment.module.css';
import { formatDayLabel, toIsoDateKey } from '../../../../utils/formatDate';
import { formatTime } from '../../../../utils/formatTime';
import type { VenueLive } from '../../../../utils/accountMoments';

type Turf = { id: string; name: string; location?: string | null; address?: string | null };

const when = (iso: string) => `${toIsoDateKey(iso) === toIsoDateKey(new Date()) ? 'Today' : formatDayLabel(iso)}, ${formatTime(iso)} IST`;

export default function VenueLiveMoment({ turf, live, onClose }: { turf: Turf; live: VenueLive; onClose: () => void }) {
  const [notice, setNotice] = useState('');
  const link = `${window.location.origin}/turfs/${turf.id}`;
  // Phones and some browsers can share to WhatsApp etc.; elsewhere the link is copied.
  const canShare = typeof navigator.share === 'function';
  const share = async () => {
    const text = `Book a slot at ${turf.name}${turf.location ? `, ${turf.location}` : ''} on TurfArena.`;
    if (canShare) {
      try { await navigator.share({ title: turf.name, text, url: link }); return; } catch { /* closed or unsupported: fall back to copying */ }
    }
    try {
      await navigator.clipboard.writeText(link);
      setNotice('Booking link copied.');
    } catch {
      window.prompt('Copy this link', link);
    }
  };
  const lines: [string, string][] = [['Courts taking bookings', String(live.courts)], ['First slot', when(live.firstSlot)]];

  return (
    <MomentScreen
      tone="volt" icon={Radio} ghost="LIVE" badge="OWNER"
      chip="Bookings open" title="You're live"
      body={`${turf.name} is on TurfArena. Players can find it and book your open slots now.`}
      onClose={onClose}
      primary={{ label: canShare ? 'Share booking link' : 'Copy booking link', icon: canShare ? Share2 : Copy, onClick: () => void share() }}
      secondary={[
        { label: 'See it as a player', icon: Eye, onClick: () => window.open(link, '_blank', 'noopener') },
        { label: 'Done', onClick: onClose },
      ]}
      notice={notice}
    >
      <div className={styles.card}>
        <div className={styles.pad}>
          <div>
            <span className={styles.label}>Venue</span>
            <strong className={styles.cardTitle}>{turf.name}</strong>
            <span className={styles.cardSub}>{turf.address || turf.location}</span>
          </div>
        </div>
        <div className={styles.pad} style={{ gap: 8, borderTop: '1px solid var(--line)' }}>
          {lines.map(([label, value]) => <div key={label} className={styles.lineItem}><span>{label}</span><strong>{value}</strong></div>)}
        </div>
        <div className={styles.pad} style={{ gap: 4, borderTop: '1px solid var(--line)' }}>
          <span className={styles.label}>Booking link for players</span>
          <span className={styles.cardSub} style={{ overflowWrap: 'anywhere' }}>{link.replace(/^https?:\/\//, '')}</span>
        </div>
      </div>
    </MomentScreen>
  );
}
