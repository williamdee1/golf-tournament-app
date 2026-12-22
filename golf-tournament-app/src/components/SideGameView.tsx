import React from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Text';
import { describeMatch, Hole, holeNumberOf, HoleScores, isScored, matchPlay, stablefordPoints } from '../utils/scoring';
import { colors, radius } from '../theme';

type Props = {
  holes: Hole[];
  playerIds: string[];
  nameOf: (playerId: string) => string;
  scores: { [playerId: string]: HoleScores };
  handicaps: { [playerId: string]: number | undefined };
  sideGame: any;
};

// A group's side game, worked out from the scores, so one added part-way through a round also covers
// the holes already played
export default function SideGameView(props: Props) {
  return props.sideGame.type === 'match' ? <Match {...props} /> : <Points {...props} />;
}

const sidesOf = ({ playerIds, sideGame }: Props) => {
  const assigned = sideGame.teamAssignments || {};
  return [playerIds.filter(id => assigned[id] === 0), playerIds.filter(id => assigned[id] === 1)];
};

function Sides({ names, values, leading }: { names: [string, string]; values?: [number, number]; leading: 0 | 1 | null }) {
  return (
    <View style={styles.sides}>
      {names.map((name, i) => (
        <View key={i} style={[styles.side, i === 1 && styles.sideDivider]}>
          <Text style={styles.sideLabel}>{i === 0 ? 'A' : 'B'}{leading === i ? ', leading' : ''}</Text>
          <Text style={styles.sideName} numberOfLines={3}>{name}</Text>
          {values && <Text style={styles.sideValue}>{values[i]}</Text>}
        </View>
      ))}
    </View>
  );
}

function Table({ headings, rows }: { headings: string[]; rows: { key: number; cells: { text: string | number; strong?: boolean; muted?: boolean }[] }[] }) {
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.headRow]}>
        {headings.map((heading, i) => <Text key={heading} style={[styles.headText, i < 2 ? styles.narrow : styles.number]}>{heading}</Text>)}
      </View>
      {rows.map((row, index) => (
        <View key={row.key} style={[styles.row, index === rows.length - 1 && { borderBottomWidth: 0 }]}>
          {row.cells.map((cell, i) => (
            <Text key={i} style={[styles.cell, i < 2 ? styles.narrow : styles.number, cell.muted && styles.muted, cell.strong && styles.strong]}>{cell.text}</Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function Match(props: Props) {
  const { holes, scores, handicaps, nameOf, sideGame } = props;
  const [sideA, sideB] = sidesOf(props);
  const names: [string, string] = [sideA.map(nameOf).join(' & ') || 'Side A', sideB.map(nameOf).join(' & ') || 'Side B'];
  const allowance = sideGame.allowance || 100;
  const match = matchPlay(holes, sideA, sideB, scores, handicaps, allowance);
  return (
    <View style={styles.wrap}>
      <Text style={styles.status}>{describeMatch(match, names[0], names[1])}</Text>
      <Sides names={names} leading={match.lead > 0 ? 0 : match.lead < 0 ? 1 : null} />
      <Table
        headings={['Hole', 'Par', 'A net', 'B net', 'Match']}
        rows={match.holes.map(hole => ({
          key: hole.holeNumber,
          cells: [
            { text: hole.holeNumber },
            { text: hole.par || '-', muted: true },
            { text: hole.netA ?? '–', strong: hole.winner === 'A' },
            { text: hole.netB ?? '–', strong: hole.winner === 'B' },
            { text: !hole.winner ? '–' : hole.lead === 0 ? 'Level' : `${hole.lead > 0 ? 'A' : 'B'} ${Math.abs(hole.lead)} up`, muted: !hole.winner },
          ],
        }))}
      />
      <Text style={styles.note}>
        {sideA.length > 1 || sideB.length > 1 ? 'The best net score on each side wins the hole. ' : 'The lower net score wins the hole. '}
        {allowance < 100 ? `Handicaps are at ${allowance}%, then strokes` : 'Strokes'} are the difference from the lowest in the match.
      </Text>
    </View>
  );
}

function Points(props: Props) {
  const { holes, playerIds, scores, handicaps, nameOf, sideGame } = props;
  const isTopX = sideGame.type === 'topX';
  const count = sideGame.x || 1;
  const [teamA, teamB] = sidesOf(props);
  let running = 0;

  const rows = holes.map((hole, index) => {
    const number = holeNumberOf(hole, index);
    const pointsOf = (id: string) => stablefordPoints(scores[id]?.[number], hole.par, hole.handicap, handicaps[id] ?? 0);
    const total = (ids: string[]) => ids.reduce((sum, id) => sum + pointsOf(id), 0);
    const best = playerIds.map(pointsOf).sort((a, b) => b - a).slice(0, count).reduce((sum, points) => sum + points, 0);
    return { number, par: hole.par, played: playerIds.some(id => isScored(scores[id]?.[number])), best, a: total(teamA), b: total(teamB) };
  });
  const totals: [number, number] = [rows.reduce((sum, row) => sum + row.a, 0), rows.reduce((sum, row) => sum + row.b, 0)];

  return (
    <View style={styles.wrap}>
      <Text style={styles.status}>
        {isTopX ? `${rows.reduce((sum, row) => sum + row.best, 0)} points`
          : totals[0] === totals[1] ? 'Teams level' : `Team ${totals[0] > totals[1] ? 'A' : 'B'} by ${Math.abs(totals[0] - totals[1])}`}
      </Text>
      {!isTopX && (
        <Sides
          names={[teamA.map(nameOf).join(', ') || 'Team A', teamB.map(nameOf).join(', ') || 'Team B']}
          values={totals}
          leading={totals[0] > totals[1] ? 0 : totals[1] > totals[0] ? 1 : null}
        />
      )}
      <Table
        headings={['Hole', 'Par', ...(isTopX ? ['Points', 'Total'] : ['Team A', 'Team B'])]}
        rows={rows.map(row => {
          if (row.played) running += row.best;
          const value = (points: number) => (row.played ? points : '–');
          return {
            key: row.number,
            cells: [
              { text: row.number },
              { text: row.par || '-', muted: true },
              ...(isTopX
                ? [{ text: value(row.best) }, { text: value(running), strong: true }]
                : [{ text: value(row.a), strong: row.a > row.b }, { text: value(row.b), strong: row.b > row.a }]),
            ],
          };
        })}
      />
      <Text style={styles.note}>
        {isTopX ? `The group's best ${count === 1 ? 'Stableford score' : `${count} Stableford scores`} on each hole, added up.` : "Each team's Stableford points, added up on every hole."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 12,
    gap: 12,
  },
  status: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.ink,
    paddingHorizontal: 2,
  },
  sides: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
  },
  side: {
    flex: 1,
    padding: 12,
  },
  sideDivider: {
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  sideLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.brass,
  },
  sideName: {
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
    marginTop: 2,
  },
  sideValue: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 4,
  },
  table: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 38,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  headRow: {
    backgroundColor: colors.surfaceSunk,
    borderBottomColor: colors.border,
  },
  headText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  cell: {
    fontSize: 15,
    color: colors.ink,
  },
  narrow: {
    width: 46,
  },
  number: {
    flex: 1,
    textAlign: 'right',
  },
  muted: {
    color: colors.muted,
  },
  strong: {
    fontWeight: '700',
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    paddingHorizontal: 2,
  },
});
