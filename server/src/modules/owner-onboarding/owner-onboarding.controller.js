import * as ownerOnboardingService from './owner-onboarding.service.js';

export const submitApplication = async (req, res, next) => {
  try {
    const application = await ownerOnboardingService.submitOwnerApplication(req.body);
    res.status(201).json({ message: 'Application submitted for review.', application });
  } catch (error) { if (error.status) res.status(error.status); next(error); }
};

export const getApplicationStatus = async (req, res, next) => {
  try { res.json(await ownerOnboardingService.getApplicationStatus(req.params.id)); }
  catch (error) { if (error.status) res.status(error.status); next(error); }
};

export const getInvitationDetails = async (req, res, next) => {
  try { res.json(await ownerOnboardingService.getInvitationDetails(req.params.token)); }
  catch (error) { if (error.status) res.status(error.status); next(error); }
};

export const completeRegistration = async (req, res, next) => {
  try { res.status(201).json(await ownerOnboardingService.completeOwnerRegistration(req.body.token, req.body.password)); }
  catch (error) { if (error.status) res.status(error.status); next(error); }
};
