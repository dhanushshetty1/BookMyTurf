import * as liveMatchService from './live-match.service.js';

/** Viewers and scorers always need the newest score: nothing may cache these replies. */
const noStore = (res) => res.set('Cache-Control', 'no-store');

export const shareMatch = async (req, res, next) => {
  try {
    noStore(res);
    res.json(await liveMatchService.shareMatch(req.user.id, req.body));
  } catch (error) {
    next(error);
  }
};

export const syncMatch = async (req, res, next) => {
  try {
    noStore(res);
    res.json(await liveMatchService.syncMatch(req.user.id, req.params.clientId, req.body));
  } catch (error) {
    // The phone needs the stored version to tell "scored on another phone" apart.
    if (error?.publicCode === 'VERSION_CONFLICT') {
      return res.status(409).json({ message: error.message, code: error.publicCode, version: error.details.version });
    }
    next(error);
  }
};

export const watchMatch = async (req, res, next) => {
  try {
    noStore(res);
    res.json(await liveMatchService.watchMatch(req.user.id, req.params.code, req.query.since));
  } catch (error) {
    next(error);
  }
};

export const listMyMatches = async (req, res, next) => {
  try {
    noStore(res);
    res.json({ matches: await liveMatchService.listMyMatches(req.user.id) });
  } catch (error) {
    next(error);
  }
};
