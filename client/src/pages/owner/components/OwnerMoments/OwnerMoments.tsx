/**
 * Owner moments (mobile/design/more-moments): "Booked in" after a walk-in is added
 * (24) and "Live now" after a new offer is created (25). Only positive numbers, as on every owner
 * screen: what was earned and games today, never open or unsold slots. The app shows the same
 * screens (mobile/src/components/owner/OwnerMoments.tsx).
 */
import React, { useState } from 'react';
import { CalendarDays, Pencil, Plus, Receipt, Share2, Tag, TicketPercent, UserPlus } from 'lucide-react';
import { MomentScreen } from '../../../../components/booking/moments/MomentScreen';
import moment from '../../../../components/booking/moments/Moment.module.css';
import type { Offer } from '../../../../services/offerService';
import { formatDayLabel, toIsoDateKey } from '../../../../utils/formatDate';
import { formatTime } from '../../../../utils/formatTime';
import { rupees } from '../../../../utils/money';
import { initialsOf, maskPhone, offerBig, offerShareText, walkInReceipt } from '../../../../utils/ownerMoments';
import styles from './OwnerMoments.module.css';

/** A walk-in as the server returns it after saving (with its turf, court and slot). */
export type SavedWalkIn = {
  bookingCode?: string | null;
  guestName?: string | null;
  guestPhone?: string | null;
  totalAmount?: number;
  bookingType?: 'FULL' | 'HALF';
  turf?: { name?: string | null } | null;
  court?: { name?: string | null } | null;
  slot?: { startTimeUTC: string; endTimeUTC: string } | null;
};

/** Share with the browser's share sheet, or copy when there is none. Returns what happened. */
async function shareOrCopy(text: string): Promise<'shared' | 'copied' | 'failed'> {
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch (error) {
    return (error as Error)?.name === 'AbortError' ? 'shared' : 'failed';
  }
}

const noticeFor = (result: 'shared' | 'copied' | 'failed', what: string) =>
  result === 'copied' ? `${what} copied: paste it into WhatsApp or a message.` : result === 'failed' ? `Couldn't share the ${what.toLowerCase()}.` : '';

/** The walk-in is booked: who, which court, when, what to collect, and today so far. */
export const WalkInMoment: React.FC<{
  walkIn: SavedWalkIn;
  /** Today's games and earnings (shown only when the walk-in plays today and there is something to show). */
  today: { games: number; earned: number } | null;
  onClose: () => void;
  onAddAnother: () => void;
  onSchedule: () => void;
}> = ({ walkIn, today, onClose, onAddAnother, onSchedule }) => {
  const [notice, setNotice] = useState('');
  const start = walkIn.slot?.startTimeUTC;
  const isToday = start ? toIsoDateKey(start) === toIsoDateKey(new Date()) : false;
  const name = walkIn.guestName || 'Walk-in';
  const range = walkIn.slot ? `${formatTime(walkIn.slot.startTimeUTC)} – ${formatTime(walkIn.slot.endTimeUTC)}` : '';
  return (
    <MomentScreen
      tone="volt" icon={UserPlus} ghost="DESK" badge="OWNER"
      chip={`Walk-in added · ${walkIn.court?.name || 'Court'} · ${start ? formatTime(start) : ''}`}
      title="Booked in"
      body="The slot is blocked for online players and the receipt is ready to send."
      onClose={onClose}
      notice={notice}
      primary={{ label: 'Add another walk-in', icon: Plus, onClick: onAddAnother }}
      secondary={[
        { label: 'Send receipt', icon: Receipt, onClick: () => { void shareOrCopy(walkInReceipt(walkIn)).then((r) => setNotice(noticeFor(r, 'Receipt'))); } },
        { label: "Today's schedule", icon: CalendarDays, onClick: onSchedule },
      ]}
    >
      <div className={moment.card}>
        <div className={moment.pad}>
          <div className={styles.person}>
            <span className={styles.avatar} aria-hidden="true">{initialsOf(name)}</span>
            <div className={styles.personText}>
              <strong className={moment.cardTitle}>{name}</strong>
              <span className={moment.cardSub}>{[maskPhone(walkIn.guestPhone), 'Walk-in'].filter(Boolean).join(' · ')}</span>
            </div>
            <span className={styles.payTag}>Pay at venue</span>
          </div>
          <div className={styles.facts}>
            <div><span className={moment.label}>Court</span><span className={moment.value}>{walkIn.court?.name || 'Court'}{walkIn.bookingType === 'HALF' ? ' (half)' : ''}</span></div>
            <div><span className={moment.label}>{isToday ? 'Today' : formatDayLabel(start)}</span><span className={moment.value}>{range}</span></div>
            <div><span className={moment.label}>To collect</span><span className={moment.value}>{rupees(walkIn.totalAmount)}</span></div>
          </div>
        </div>
      </div>
      {isToday && today && today.games > 0 && (
        <div className={`${moment.card} ${styles.today}`}>
          <div className={moment.pad}>
            <span className={moment.label}>Today so far</span>
            <div className={styles.todayRow}>
              <div><strong className={`${moment.bigNumber} ${moment.toneText}`}>{rupees(today.earned)}</strong><span className={moment.cardSub}>earned</span></div>
              <div><strong className={moment.bigNumber}>{today.games}</strong><span className={moment.cardSub}>{today.games === 1 ? 'game' : 'games'}</span></div>
            </div>
          </div>
        </div>
      )}
    </MomentScreen>
  );
};

/** A new offer is saved: what players get, when it runs, and a way to share it. */
export const OfferLiveMoment: React.FC<{ offer: Offer; onClose: () => void; onEdit: () => void; onAll: () => void }> = ({ offer, onClose, onEdit, onAll }) => {
  const [notice, setNotice] = useState('');
  const live = offer.status === 'ACTIVE';
  const scheduled = offer.status === 'SCHEDULED';
  const hiddenCode = offer.kind === 'COUPON' && offer.code && !offer.showCode;
  return (
    <MomentScreen
      tone="volt" icon={Tag} ghost="DEAL" badge="OWNER"
      chip={live ? 'Offer live · players can book it now' : scheduled ? `Offer scheduled · starts ${formatDayLabel(offer.startsAt)}` : 'Offer saved · paused'}
      title={live ? 'Live now' : scheduled ? 'All set' : 'Saved'}
      body={live
        ? hiddenCode
          ? 'Players who type the code get the offer price at checkout. Share it with your regulars.'
          : "It's on your venue page and in search. Players get the offer price at checkout."
        : scheduled
          ? `It goes live on ${formatDayLabel(offer.startsAt)}. Players will get the offer price at checkout.`
          : "Players won't see it until you resume it on Offers."}
      onClose={onClose}
      notice={notice}
      primary={{ label: 'Share offer', icon: Share2, onClick: () => { void shareOrCopy(offerShareText(offer, window.location.origin)).then((r) => setNotice(noticeFor(r, 'Offer'))); } }}
      secondary={[{ label: 'Edit offer', icon: Pencil, onClick: onEdit }, { label: 'All offers', icon: TicketPercent, onClick: onAll }]}
    >
      <div className={styles.ticket}>
        <div className={styles.ticketHead}>
          <span className={styles.ticketKind}>{offer.title || offer.kindLabel}</span>
          {offer.code && <span className={styles.codeTag}>{offer.code}</span>}
        </div>
        <strong className={styles.ticketBig}>{offerBig(offer)}</strong>
        <span className={styles.ticketSub}>{[offer.kindLabel, ...offer.conditions].filter(Boolean).join(' · ')}</span>
      </div>
      <div className={styles.tiles}>
        {offer.maxDiscount ? <div className={styles.tile}><strong>{rupees(offer.maxDiscount)}</strong><span>Most off a booking</span></div> : null}
        <div className={styles.tile}><strong>{offer.endsAt ? formatDayLabel(offer.endsAt) : 'No end'}</strong><span>Runs until</span></div>
        {offer.venue?.name && <div className={styles.tile}><strong>{offer.venue.name}</strong><span>Venue</span></div>}
      </div>
    </MomentScreen>
  );
};
