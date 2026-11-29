import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

// The phone's "reduce motion" setting, shared: one read and one listener for the whole
// app, however many animated components ask for it.
let reduceMotion = false;
let started = false;
const listeners = new Set<() => void>();

const set = (value: boolean) => {
  reduceMotion = value;
  listeners.forEach((notify) => notify());
};

const subscribe = (notify: () => void) => {
  if (!started) {
    started = true;
    AccessibilityInfo.isReduceMotionEnabled().then(set, () => undefined);
    AccessibilityInfo.addEventListener('reduceMotionChanged', set);
  }
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};

/** True while the phone's "reduce motion" setting is on; updates if it changes. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(subscribe, () => reduceMotion, () => false);
}
