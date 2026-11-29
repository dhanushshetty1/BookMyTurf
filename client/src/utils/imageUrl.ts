import { IMAGE_BASE_URL } from '../config';

export const resolveImageUrl = (imagePath: string | null | undefined): string => {
  if (!imagePath) return '';

  try {
    const absoluteUrl = new URL(imagePath);
    if (absoluteUrl.protocol === 'https:' || (import.meta.env.DEV && absoluteUrl.protocol === 'http:')) {
      return absoluteUrl.href;
    }
  } catch {
    // Local uploads are relative paths and are resolved below.
  }

  return `${IMAGE_BASE_URL.replace(/\/+$/, '')}/${imagePath.replace(/^\/+/, '')}`;
};

export const cssImageUrl = (imagePath: string | null | undefined): string => {
  const safeUrl = resolveImageUrl(imagePath).replace(/["\\\n\r]/g, '');
  return `url("${safeUrl}")`;
};

/**
 * A venue's cover photo path: its own first photo, else the first photo of one of its open
 * courts (owners often add photos to courts only), else null (callers fall back to stock).
 */
export const venueCoverPath = (turf: { images?: string[] | null; courts?: { status?: string; images?: string[] | null }[] | null } | null | undefined): string | null =>
  turf?.images?.[0]
  || (turf?.courts || []).find((c) => c.status !== 'INACTIVE' && c.images?.length)?.images?.[0]
  || null;
