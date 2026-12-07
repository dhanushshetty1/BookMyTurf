import { Share } from 'react-native';
import * as Linking from 'expo-linking';
import { CONFIG } from '../../../lib/config';

/** Where a code opens: the website when it's set (works without the app), else the app itself. */
export const watchLink = (code: string) =>
  (CONFIG.WEB_URL ? `${CONFIG.WEB_URL}/live/${code}` : Linking.createURL(`/watch/${code}`));

/** Opens the share sheet with the match code and link (e.g. to the team's WhatsApp group). */
export const shareWatchCode = (code: string, title: string) =>
  Share.share({ message: `Watch ${title} live on TurfArena.\nMatch code: ${code}\n${watchLink(code)}` }).catch(() => undefined);
