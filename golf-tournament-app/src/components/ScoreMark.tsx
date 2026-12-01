import React from 'react';
import { View, StyleSheet, StyleProp, ViewStyle } from 'react-native';
import Text from './Text';
import { scoreLook } from '../utils/scoring';
import { colors, fonts } from '../theme';

type Props = {
  score: number;
  par: number;
  size?: number;
  suffix?: string;
  style?: StyleProp<ViewStyle>;
};

// A score in a box coloured by how it compares with par (pars are left plain)
export default function ScoreMark({ score, par, size = 44, suffix = '', style }: Props) {
  const look = scoreLook(score, par);
  return (
    <View style={[
      styles.box,
      { width: size, height: size, borderRadius: Math.round(size / 5) },
      look.fill ? { backgroundColor: look.fill } : styles.plain,
      style,
    ]}>
      <Text style={[styles.text, { color: look.text, fontSize: Math.round(size * 0.55), lineHeight: Math.round(size * 0.7) }]}>
        {score}{suffix}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  plain: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  text: {
    fontFamily: fonts.display,
    fontWeight: '600',
  },
});
