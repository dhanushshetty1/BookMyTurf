// Old app versions: once the super admin sets "Oldest app version allowed", the app sends its
// version with every request (X-App-Version) and older ones get 426 APP_UPDATE_REQUIRED. The app
// then shows its "update needed" screen. Requests without the header (the website, scripts and
// the Razorpay webhook) are never stopped.
import { getPlatformSetting, versionNumber, versionText } from '../config/platform-settings.js';

export const APP_VERSION_HEADER = 'x-app-version';

/** Whether this app version must update first. */
export const mustUpdate = (appVersion, minimum = getPlatformSetting('minAppVersion')) => {
  if (!minimum || !appVersion) return false;
  const version = versionNumber(appVersion);
  return version !== null && version < minimum;
};

export const appVersionGate = (req, res, next) => {
  const minimum = getPlatformSetting('minAppVersion');
  if (!mustUpdate(req.get(APP_VERSION_HEADER), minimum)) return next();
  return res.status(426).json({
    code: 'APP_UPDATE_REQUIRED',
    minVersion: versionText(minimum),
    message: `This version of the app is too old. Update to ${versionText(minimum)} or newer to keep booking.`,
  });
};
