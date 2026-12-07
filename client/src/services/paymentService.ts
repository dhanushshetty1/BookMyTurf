import api from './api';

/** A specific court and slot, or "any court" of a court set at a start time (the server picks a free one). */
export type BookingOrderItem =
  | { courtId: string; slotId: string; bookingType: 'FULL' | 'HALF' }
  | { courtSetId: string; startTimeUTC: string };

export type CreatePaymentOrderPayload = {
  turfId: string;
  items: BookingOrderItem[];
  /** A coupon code the player applied (the best automatic offer applies either way). */
  code?: string;
};

export type VerifyPaymentPayload = {
  bookingGroupId: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export const paymentService = {
  createOrder: async (payload: CreatePaymentOrderPayload) => {
    const response = await api.post('/payments/create-order', payload);
    return response.data;
  },

  verifyPayment: async (payload: VerifyPaymentPayload) => {
    const response = await api.post('/payments/verify', payload);
    return response.data;
  },

  cancelPayment: async (bookingGroupId: string, reason?: string) => {
    const response = await api.post('/payments/cancel', { bookingGroupId, reason });
    return response.data;
  },
};
