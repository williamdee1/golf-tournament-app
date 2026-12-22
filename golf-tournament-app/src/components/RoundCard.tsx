import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import Text from './Text';
import { colors, radius } from '../theme';
import { shortNames } from '../utils/courses';
import { holeNumberOf, isScored, scoreLook, HoleScores, Hole } from '../utils/scoring';

type Row = { id: string; name: string; scores: HoleScores | undefined };

type Props = {
  holes: Hole[];
  rows: Row[];
  currentHoleIndex?: number;
  // Tapping a hole number (e.g. to go back to scoring that hole)
  onHolePress?: (index: number) => void;
};

// The whole round at a glance, ruled like a paper scorecard: each nine across the screen (hole, par, then
// one row per player) with its total, so nothing needs scrolling sideways. Round totals are at the bottom.
export default function RoundCard({ holes, rows, currentHoleIndex, onHolePress }: Props) {
  const nines: { label: string; start: number; holes: Hole[] }[] = [];
  for (let start = 0; start < holes.length; start += 9) {
    nines.push({ label: start === 0 ? 'Out' : start === 9 ? 'In' : 'Tot', start, holes: holes.slice(start, start + 9) });
  }
  const sum = (scores: HoleScores | undefined, part: Hole[], start: number) => {
    const played = part.map((hole, i) => scores?.[holeNumberOf(hole, start + i)]).filter(isScored);
    return played.length > 0 ? String(played.reduce((total, score) => total + score, 0)) : '';
  };
  const names = shortNames(rows.map(row => row.name));
  const parSum = (part: Hole[]) => part.reduce((total, hole) => total + (hole.par || 0), 0);

  return (
    <View style={{ gap: 14 }}>
      {nines.map(nine => (
        <View key={nine.start} style={styles.card}>
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.label, styles.headText]}>Hole</Text>
            {nine.holes.map((hole, i) => {
              const index = nine.start + i;
              const isCurrent = index === currentHoleIndex;
              return (
                <TouchableOpacity
                  key={index}
                  style={[styles.cell, isCurrent && styles.currentHole]}
                  onPress={onHolePress ? () => onHolePress(index) : undefined}
                  disabled={!onHolePress}
                  accessibilityLabel={`Hole ${holeNumberOf(hole, index)}`}
                >
                  <Text style={styles.headText}>{holeNumberOf(hole, index)}</Text>
                </TouchableOpacity>
              );
            })}
            <View style={[styles.cell, styles.sumCell]}><Text style={styles.headText}>{nine.label}</Text></View>
          </View>
          <View style={[styles.row, styles.parRow]}>
            <Text style={[styles.label, styles.parText]}>Par</Text>
            {nine.holes.map((hole, i) => (
              <View key={i} style={styles.cell}>
                <Text style={styles.parText}>{hole.par || '-'}</Text>
              </View>
            ))}
            <View style={[styles.cell, styles.sumCell]}><Text style={styles.parText}>{parSum(nine.holes)}</Text></View>
          </View>
          {rows.map((row, rowIndex) => (
            <View key={row.id} style={[styles.row, rowIndex === rows.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={[styles.label, styles.name]} numberOfLines={1}>{names[rowIndex]}</Text>
              {nine.holes.map((hole, i) => {
                const score = row.scores?.[holeNumberOf(hole, nine.start + i)];
                const look = isScored(score) && hole.par ? scoreLook(score, hole.par) : null;
                return (
                  <View key={i} style={[styles.cell, look?.fill ? { backgroundColor: look.fill } : null]}>
                    {isScored(score) && <Text style={[styles.score, { color: look?.text || colors.ink }]}>{score}</Text>}
                  </View>
                );
              })}
              <View style={[styles.cell, styles.sumCell]}><Text style={styles.score}>{sum(row.scores, nine.holes, nine.start)}</Text></View>
            </View>
          ))}
        </View>
      ))}
      {holes.length > 9 && (
        <View style={styles.card}>
          {rows.map((row, index) => (
            <View key={row.id} style={[styles.totalRow, index === rows.length - 1 && { borderBottomWidth: 0 }]}>
              <Text style={styles.totalName} numberOfLines={2}>{row.name}</Text>
              <Text style={styles.totalValue}>{sum(row.scores, holes, 0) || '-'}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 38,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headRow: {
    minHeight: 34,
    backgroundColor: colors.greenSoft,
  },
  parRow: {
    minHeight: 28,
    backgroundColor: colors.surfaceSunk,
  },
  label: {
    width: 70,
    paddingLeft: 7,
    paddingRight: 3,
    alignSelf: 'center',
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  sumCell: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 36,
    borderLeftColor: colors.borderStrong,
    backgroundColor: colors.surfaceSunk,
  },
  headText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.green,
  },
  currentHole: {
    borderBottomWidth: 3,
    borderBottomColor: colors.brass,
  },
  parText: {
    fontSize: 13,
    color: colors.muted,
  },
  name: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  score: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  totalName: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '700',
    color: colors.ink,
  },
});
