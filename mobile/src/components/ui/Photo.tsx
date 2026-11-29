import React from 'react';
import { StyleSheet, type StyleProp } from 'react-native';
import { Image, type ImageStyle } from 'expo-image';

/**
 * A venue or court photo: cached in memory and on the phone (so a photo seen once shows
 * instantly next time), filling its box, with a short fade when it first arrives.
 * Fills its parent by default.
 */
export const Photo: React.FC<{ uri?: string | null; style?: StyleProp<ImageStyle>; label?: string }> = ({ uri, style, label }) => (
  <Image
    source={uri ? { uri } : null}
    style={style ?? StyleSheet.absoluteFill}
    contentFit="cover"
    cachePolicy="memory-disk"
    transition={150}
    accessibilityLabel={label}
    accessibilityIgnoresInvertColors
  />
);
