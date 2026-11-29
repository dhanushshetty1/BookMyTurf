import * as paymentService from './payment.service.js';
import crypto from 'node:crypto';

export const createOrder = async (req, res, next) => {
  try {
    const order = await paymentService.createOrder(req.user, req.body);
    res.status(201).json(order);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const verifyPayment = async (req, res, next) => {
  try {
    const result = await paymentService.verifyPayment(req.user, req.body);
    res.json(result);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const cancelPayment = async (req, res, next) => {
  try {
    const booking = await paymentService.cancelPendingPayment(req.user, req.body);
    res.json({ booking });
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const razorpayWebhook = async (req, res, next) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) return res.status(503).json({ message: 'Razorpay webhook secret is not configured' });
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ message: 'Invalid Razorpay webhook body' });

    const signature = req.get('x-razorpay-signature') || '';
    const expected = crypto.createHmac('sha256', webhookSecret).update(req.body).digest();
    const provided = Buffer.from(signature, 'hex');
    if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
      return res.status(400).json({ message: 'Invalid Razorpay webhook signature' });
    }

    const payload = JSON.parse(req.body.toString('utf8'));
    const event = payload.event;
    const entity = payload.payload?.payment?.entity || payload.payload?.refund?.entity;
    await paymentService.processRazorpayWebhook(event, entity);
    return res.sendStatus(200);
  } catch (error) {
    next(error);
  }
};
