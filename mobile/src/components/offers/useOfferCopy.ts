import { useState } from 'react';
import * as Clipboard from 'expo-clipboard';

/** Copies a coupon code; `copied` is the code for two seconds after, to say "Copied". */
export function useOfferCopy() {
  const [copied, setCopied] = useState('');
  const copy = async (code: string) => {
    await Clipboard.setStringAsync(code);
    setCopied(code);
    setTimeout(() => setCopied(''), 2000);
  };
  return { copied, copy };
}
