import { useState } from 'react';

/** Copies a coupon code; `copied` is the code for two seconds after, to say "Copied". */
export function useCopy() {
  const [copied, setCopied] = useState('');
  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(code);
      window.setTimeout(() => setCopied(''), 2000);
    } catch { /* the code is on screen to type */ }
  };
  return { copied, copy };
}
