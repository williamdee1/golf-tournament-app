import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { scoreLook } from '../utils/scoring';

type Props = {
  score: number;
  par: number;
  size?: number;
  suffix?: string;
};

// A score drawn the way paper scorecards mark it: circled under par, boxed over par (twice for an
// eagle or a double bogey), as well as coloured, so it can be read without relying on colour
export default function ScoreMark({ score, par, size = 44, suffix = '' }: Props) {
  const look = scoreLook(score, par);
  const text = (
    <Text style={[styles.text, { color: look.color, fontSize: Math.round(size * 0.5) }]}>
      {score}{suffix}
    </Text>
  );
  if (look.shape === 'none') {
    return <View style={[styles.box, { width: size, height: size }]}>{text}</View>;
  }

  const round = look.shape === 'circle' || look.shape === 'doubleCircle';
  const frame = (child: React.ReactNode, frameSize: number) => (
    <View style={[styles.box, {
      width: frameSize,
      height: frameSize,
      borderWidth: 2,
      borderColor: look.color,
      borderRadius: round ? frameSize / 2 : 3,
    }]}>
      {child}
    </View>
  );
  const double = look.shape === 'doubleCircle' || look.shape === 'doubleSquare';
  return double ? frame(frame(text, size - 8), size) : frame(text, size);
}

const styles = StyleSheet.create({
  box: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontWeight: '500',
  },
});
