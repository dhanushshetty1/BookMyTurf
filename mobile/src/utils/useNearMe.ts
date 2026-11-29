import { useCallback, useState } from 'react';
import * as Location from 'expo-location';
import type { GeoPoint } from './geo';

/**
 * "Near me" for turf lists (Home, Turfs): asks for location once when the player taps it.
 * `notice` explains when location is off or unavailable; search still works without it.
 */
export function useNearMe() {
  const [position, setPosition] = useState<GeoPoint | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');

  const locate = useCallback(async (): Promise<boolean> => {
    setLocating(true);
    setNotice('');
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setNotice('Location is off. You can still search by turf or area.');
        return false;
      }
      const { coords } = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setPosition({ latitude: coords.latitude, longitude: coords.longitude });
      return true;
    } catch {
      setNotice('Location is unavailable. You can still search by turf or area.');
      return false;
    } finally {
      setLocating(false);
    }
  }, []);

  /** Hide the notice (e.g. the player moved on to another sort). */
  const dismiss = useCallback(() => setNotice(''), []);

  return { position, locating, notice, locate, dismiss };
}
