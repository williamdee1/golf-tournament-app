import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import Text from './Text';
import { colors, fonts, radius } from '../theme';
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

const NAME_WIDTH = 66;

// The whole round at a glance: each nine across the screen (hole, par, then one row per player), with
// nine-hole and round totals, so nothing needs scrolling sideways
export default function RoundCard({ holes, rows, currentHoleIndex, onHolePress }: Props) {
  const nines: { label: string; start: number; holes: Hole[] }[] = [];
  for (let start = 0; start < holes.length; start += 9) {
    nines.push({ label: start === 0 ? 'Out' : start === 9 ? 'In' : 'Tot', start, holes: holes.slice(start, start + 9) });
  }
  const sum = (scores: HoleScores | undefined, part: Hole[], start: number) => {
    let total = 0;
    let any = false;
    part.forEach((hole, i) => {
      const score = scores?.[holeNumberOf(hole, start + i)];
      if (isScored(score)) { total += score; any = true; }
    });
    return any ? String(total) : '';
  };
  const names = shortNames(rows.map(row => row.name));
  const parSum = (part: Hole[]) => part.reduce((total, hole) => total + (hole.par || 0), 0);

  return (
    <View style={styles.card}>
      {nines.map(nine => (
        <View key={nine.start} style={styles.nine}>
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
                  <Text style={[styles.headText, isCurrent && styles.currentHoleText]}>{holeNumberOf(hole, index)}</Text>
                </TouchableOpacity>
              );
            })}
            <Text style={[styles.sumCell, styles.headText]}>{nine.label}</Text>
          </View>
          <View style={[styles.row, styles.parRow]}>
            <Text style={[styles.label, styles.parText]}>Par</Text>
            {nine.holes.map((hole, i) => (
              <View key={i} style={[styles.cell, styles.parCell]}>
                <Text style={styles.parText}>{hole.par || '-'}</Text>
              </View>
            ))}
            <Text style={[styles.sumCell, styles.parText]}>{parSum(nine.holes)}</Text>
          </View>
          {rows.map((row, rowIndex) => (
            <View key={row.id} style={styles.row}>
              <Text style={[styles.label, styles.name]} numberOfLines={1}>{names[rowIndex]}</Text>
              {nine.holes.map((hole, i) => {
                const score = row.scores?.[holeNumberOf(hole, nine.start + i)];
                const look = isScored(score) && hole.par ? scoreLook(score, hole.par) : null;
                return (
                  <View key={i} style={styles.cell}>
                    {isScored(score) ? (
                      <View style={[styles.scoreBox, look?.fill ? { backgroundColor: look.fill } : null]}>
                        <Text style={[styles.score, { color: look?.text || colors.ink }]}>{score}</Text>
                      </View>
                    ) : (
                      <Text style={styles.empty}>·</Text>
                    )}
                  </View>
                );
              })}
              <Text style={[styles.sumCell, styles.sumText]}>{sum(row.scores, nine.holes, nine.start)}</Text>
            </View>
          ))}
        </View>
      ))}
      {holes.length > 9 && (
        <View style={styles.totals}>
          {rows.map(row => {
            const total = sum(row.scores, holes, 0);
            return (
              <View key={row.id} style={styles.totalItem}>
                <Text style={styles.totalName} numberOfLines={1}>{row.name}</Text>
                <Text style={styles.totalValue}>{total || '-'}</Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
  nine: {
    paddingVertical: 6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  headRow: {
    minHeight: 32,
    borderBottomColor: colors.border,
  },
  parRow: {
    minHeight: 28,
  },
  label: {
    width: NAME_WIDTH,
    paddingRight: 4,
  },
  cell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    minHeight: 32,
  },
  sumCell: {
    width: 34,
    textAlign: 'center',
  },
  headText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
  currentHole: {
    borderRadius: radius.pill,
    backgroundColor: colors.green,
    minHeight: 26,
    marginHorizontal: 2,
  },
  currentHoleText: {
    color: colors.cream,
  },
  parCell: {
    minHeight: 28,
  },
  parText: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
  },
  name: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'left',
  },
  scoreBox: {
    width: 26,
    height: 26,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  score: {
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '600',
  },
  empty: {
    color: colors.placeholder,
    fontSize: 14,
  },
  sumText: {
    fontFamily: fonts.display,
    fontSize: 17,
    fontWeight: '600',
    color: colors.ink,
  },
  totals: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 10,
    paddingBottom: 6,
  },
  totalItem: {
    flexGrow: 1,
    minWidth: 70,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunk,
  },
  totalName: {
    fontSize: 12,
    color: colors.muted,
  },
  totalValue: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
  },
});
