import { IMAGE_BASE_URL } from '../lib/config';

export const FALLBACK_TURF_IMAGE = 'https://images.unsplash.com/photo-1579952363873-27f3bade9f55?q=80&w=1200&auto=format&fit=crop';

export const resolveImageUrl = (imagePath: string | null | undefined): string => {
  if (!imagePath) return '';
  if (/^https?:\/\//i.test(imagePath)) return imagePath;
  return `${IMAGE_BASE_URL.replace(/\/+$/, '')}/${imagePath.replace(/^\/+/, '')}`;
};

export const turfImage = (path?: string | null) => resolveImageUrl(path) || FALLBACK_TURF_IMAGE;

/**
 * A venue's cover photo path: its own first photo, else the first photo of one of its open
 * courts (owners often add photos to courts only), else null (callers fall back to stock).
 */
export const venueCoverPath = (turf: { images?: string[] | null; courts?: { status?: string; images?: string[] | null }[] | null } | null | undefined): string | null =>
  turf?.images?.[0]
  || (turf?.courts || []).find((c) => c.status !== 'INACTIVE' && c.images?.length)?.images?.[0]
  || null;

/** The venue's cover as an image URL (stock photo when there is none). */
export const venueCover = (turf: Parameters<typeof venueCoverPath>[0]) => turfImage(venueCoverPath(turf));
