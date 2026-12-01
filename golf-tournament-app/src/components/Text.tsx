import React from 'react';
import { Text as RNText, TextProps, StyleSheet } from 'react-native';
import { fonts } from '../theme';

// Text in the app's body font. A style that sets its own fontFamily (e.g. the serif) still wins.
export default function Text(props: TextProps) {
  return <RNText {...props} style={[styles.base, props.style]} />;
}

const styles = StyleSheet.create({
  base: {
    fontFamily: fonts.body,
  },
});
