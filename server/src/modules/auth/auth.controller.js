import * as authService from './auth.service.js';
import * as pushOutbox from '../../core/services/push-outbox.repo.js';

export const registerUser = async (req, res, next) => {
  try {
    const user = await authService.register(req.body);
    res.status(201).json(user);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const loginUser = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await authService.login(email, password);
    res.json(user);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const verifyEmail = async (req, res, next) => {
  try {
    res.json(await authService.verifyEmail(req.body.email, req.body.code));
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const resendEmailVerification = async (req, res, next) => {
  try {
    res.json(await authService.resendEmailVerification(req.body.email));
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const getUserProfile = async (req, res, next) => {
  try {
    const user = await authService.getProfile(req.user.id);
    res.json(user);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

const handle = (work) => async (req, res, next) => {
  try {
    res.json(await work(req));
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const updateProfile = handle((req) => authService.updateProfile(req.user.id, req.body));
export const changePassword = handle((req) => authService.changePassword(req.user.id, req.body.currentPassword, req.body.newPassword));
export const savePushToken = handle(async (req) => {
  await pushOutbox.savePushToken(req.user.id, req.body.token, req.body.platform);
  return { saved: true };
});
export const removePushToken = handle(async (req) => {
  await pushOutbox.removePushToken(req.body.token);
  return { removed: true };
});
export const deleteOwnAccount = handle((req) => authService.deleteOwnAccount(req.user.id, req.body.password));

const respond = (work) => async (req, res, next) => {
  try {
    res.json(await work(req));
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const requestPhoneCode = respond((req) => authService.requestPhoneCode(req.body.phone));
export const verifyPhoneCode = respond((req) => authService.verifyPhoneCode(req.body.phone, req.body.code));
export const completePhoneSignup = respond((req) => authService.completePhoneSignup(req.body));
export const requestPasswordReset = respond((req) => authService.requestPasswordReset(req.body.email));
export const resetPassword = respond((req) => authService.resetPassword(req.body));
