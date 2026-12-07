// Admin lookups. Read-only: every change stays in the admin dashboard, where it is checked and
// written to the activity log. Staff admins (ADMIN) get what their dashboard shows them; the
// activity log is for the super admin only, as in the dashboard.
import { z } from 'zod';
import * as adminService from '../../admin/admin.service.js';
import { settingValueText } from '../../../core/config/platform-settings.js';
import { getOwnerRulesView, getRefundPolicyView } from '../../offer/offer.service.js';
import { istDay, istRange, istTime } from '../chat.time.js';
import { defineTool } from './registry.js';
import { ADMINS, rupees, searchText } from './shared.js';

const PAGE = 12;
const when = (instant) => `${istDay(instant)}, ${istTime(instant)}`;
const listed = ({ items, total }) => ({ total, shown: items.length });

export const adminOverview = defineTool({
  name: 'admin_overview',
  description: 'The admin home: what needs attention (owner requests, refunds needing help, venues without slots, suspended accounts), '
    + 'today\'s numbers, the last 7 days of confirmed bookings, and all-time totals.',
  roles: ADMINS,
  status: 'Checking what needs attention…',
  input: z.object({}),
  run: async () => {
    const o = await adminService.getOverview();
    return {
      date: o.date,
      needsAttention: o.attention,
      today: { gamesPlayed: o.today.games, gameValue: rupees(o.today.gameValue), bookingsMade: o.today.bookingsMade, newPlayers: o.today.newPlayers },
      last7Days: o.trend.slice(-7).map((d) => ({ day: d.day, bookingsMade: d.bookings, value: rupees(d.amount) })),
      totals: o.totals,
    };
  },
});

export const adminFindAccounts = defineTool({
  name: 'admin_find_accounts',
  description: 'Find accounts by name, email or phone, optionally by role (USER = player, OWNER, STAFF = admins) and status.',
  roles: ADMINS,
  status: 'Searching accounts…',
  input: z.object({
    search: searchText.optional(),
    role: z.enum(['USER', 'OWNER', 'STAFF']).optional(),
    status: z.enum(['active', 'inactive', 'deleted']).optional(),
  }),
  run: async ({ search = '', role = '', status = '' }) => {
    const page = await adminService.listAccounts({ search, role, status, page: 1, pageSize: PAGE });
    return {
      ...listed(page),
      accounts: page.items.map((a) => ({
        name: a.name, email: a.email, role: a.role,
        state: a.deletedAt ? 'deleted' : a.isActive ? 'active' : 'suspended',
        joined: istDay(a.createdAt), venues: a._count.turfs, bookings: a._count.bookings,
      })),
    };
  },
});

export const adminFindBookings = defineTool({
  name: 'admin_find_bookings',
  description: 'Find bookings by booking code, player or guest name/email, venue or court, optionally by status (or WALK_IN), newest first.',
  roles: ADMINS,
  status: 'Searching bookings…',
  input: z.object({
    search: searchText.optional(),
    status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED', 'WALK_IN']).optional(),
  }),
  run: async ({ search = '', status = '' }) => {
    const page = await adminService.listBookings({ search, status, page: 1, pageSize: PAGE });
    return {
      ...listed(page),
      bookings: page.items.map((b) => ({
        code: b.bookingCode,
        status: b.bookingStatus,
        payment: b.paymentStatus,
        amount: rupees(b.totalAmount),
        walkIn: b.isOffline,
        player: b.isOffline ? b.guestName : b.user?.name,
        playerEmail: b.isOffline ? null : b.user?.email,
        venue: b.turf?.name,
        court: b.court?.name,
        when: istRange(b.slot.startTimeUTC, b.slot.endTimeUTC),
        booked: when(b.createdAt),
        refund: b.payment?.refund ? b.payment.refund.status : null,
      })),
    };
  },
});

export const adminVenues = defineTool({
  name: 'admin_venues',
  description: 'Find venues by name, area, address or owner, optionally by status (ACTIVE, INACTIVE = hidden, MAINTENANCE, NO_SLOTS = open but nothing bookable).',
  roles: ADMINS,
  status: 'Searching venues…',
  input: z.object({
    search: searchText.optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'MAINTENANCE', 'NO_SLOTS']).optional(),
  }),
  run: async ({ search = '', status = '' }) => {
    const page = await adminService.listTurfs({ search, status, page: 1, pageSize: PAGE });
    return {
      ...listed(page),
      venues: page.items.map((t) => ({
        name: t.name, area: t.location, status: t.status, owner: t.owner?.name, ownerEmail: t.owner?.email,
        ownerActive: t.owner?.isActive, courts: t._count.courts, bookings: t._count.bookings, added: istDay(t.createdAt),
      })),
    };
  },
});

export const adminPayments = defineTool({
  name: 'admin_payments',
  description: 'Find payments and refunds by booking code or player email. status: PENDING, SUCCESS, FAILED, REFUNDS (any refund) '
    + 'or REFUND_ATTENTION (refunds Razorpay could not complete, waiting for an admin).',
  roles: ADMINS,
  status: 'Checking payments and refunds…',
  input: z.object({
    search: searchText.optional(),
    status: z.enum(['PENDING', 'SUCCESS', 'FAILED', 'REFUNDS', 'REFUND_ATTENTION']).optional(),
  }),
  run: async ({ search = '', status = '' }) => {
    const page = await adminService.listPayments({ search, status, page: 1, pageSize: PAGE });
    return {
      ...listed(page),
      payments: page.items.map((p) => {
        const booking = p.booking || p.bookingGroup;
        return {
          amount: rupees(p.amount),
          status: p.status,
          mode: p.provider,
          failure: p.failureReason,
          paid: when(p.createdAt),
          codes: p.booking ? [p.booking.bookingCode] : (p.bookingGroup?.bookings || []).map((b) => b.bookingCode),
          venue: booking?.turf?.name,
          player: booking?.user?.name,
          playerEmail: booking?.user?.email,
          refund: p.refund ? {
            status: p.refund.status, amount: rupees(p.refund.amountPaise / 100), attempts: p.refund.attemptCount,
            failure: p.refund.failureReason, done: p.refund.processedAt ? when(p.refund.processedAt) : null,
          } : null,
        };
      }),
    };
  },
});

export const adminActivity = defineTool({
  name: 'admin_activity',
  description: 'The admin activity log: who changed what, newest first. Filter by text (summary or admin name) and type.',
  roles: ['SUPER_ADMIN'],
  status: 'Reading the activity log…',
  input: z.object({
    search: searchText.optional(),
    type: z.enum(['VENUE', 'COURT', 'ACCOUNT', 'BOOKING', 'REFUND', 'OWNER_REQUEST', 'SETTINGS']).optional(),
  }),
  run: async ({ search = '', type = '' }) => {
    const page = await adminService.listActivity({ search, status: type, page: 1, pageSize: 15 });
    return { ...listed(page), entries: page.items.map((a) => ({ when: when(a.createdAt), admin: a.actorName, what: a.summary, type: a.targetType })) };
  },
});

export const adminSettings = defineTool({
  name: 'admin_settings',
  description: 'Every platform setting with its current value (and whether it is the default), the refund steps and what owners may offer.',
  roles: ADMINS,
  status: 'Reading the settings…',
  input: z.object({}),
  run: async () => {
    const [rules, refunds] = await Promise.all([getOwnerRulesView(), getRefundPolicyView()]);
    return {
      settings: adminService.getSettings().map((s) => ({ setting: s.label, value: settingValueText(s.key, s.value), isDefault: s.isDefault, about: s.help })),
      refundPolicy: refunds.preview,
      ownerOfferRules: rules.map((r) => ({ kind: r.label, allowed: r.enabled, maxPercent: r.maxPercent, maxRupeesOff: r.maxAmount })),
    };
  },
});

export const ADMIN_TOOLS = [adminOverview, adminFindAccounts, adminFindBookings, adminVenues, adminPayments, adminActivity, adminSettings];
