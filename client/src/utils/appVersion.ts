/**
 * App versions as the server stores them: "1.2.3" is 10203 (minor and patch below 100), 0 is
 * none. Used by the admin's "Oldest app version allowed" setting and the app's update check.
 * The app and the website have the same file (mobile|client/src/utils/appVersion.ts).
 */
export const versionNumber = (text: string | null | undefined): number | null => {
  const match = /^\s*(\d{1,2})\.(\d{1,2})(?:\.(\d{1,2}))?\s*$/.exec(String(text ?? ''));
  return match ? Number(match[1]) * 10_000 + Number(match[2]) * 100 + Number(match[3] || 0) : null;
};

export const versionText = (value: number) => `${Math.floor(value / 10_000)}.${Math.floor(value / 100) % 100}.${value % 100}`;

type SettingShape = { min: number; max: number; step: number; value: number; version?: boolean };

/** A platform setting as it is typed in the admin form ("1.2.0", or empty for off). */
export const settingDraft = (s: SettingShape, value = s.value) => (s.version ? (value ? versionText(value) : '') : String(value));

/** The value typed for a platform setting, or why it can't be saved. */
export function readSetting(raw: string, s: SettingShape): { value: number; problem?: undefined } | { problem: string } {
  const text = raw.trim();
  if (s.version) {
    if (text === '' || /^off$/i.test(text)) return { value: 0 };
    const value = versionNumber(text);
    return value === null ? { problem: 'Write a version like 1.2.0, or leave it empty for off.' } : { value };
  }
  const value = Number(text);
  if (text === '' || !Number.isFinite(value)) return { problem: 'Enter a number.' };
  if (value < s.min || value > s.max) return { problem: `Between ${s.min} and ${s.max}.` };
  if (s.step >= 1 && !Number.isInteger(value)) return { problem: 'Whole numbers only.' };
  return { value };
}
