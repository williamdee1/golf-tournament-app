import React from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Text';
import { describeMatch, Hole, holeNumberOf, HoleScores, isScored, matchPlay, stablefordPoints } from '../utils/scoring';
import { plural } from '../utils/courses';
import { colors, fonts, radius } from '../theme';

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

function Sides({ labels, names, values, leading }: { labels?: [string, string]; names: [string, string]; values?: [number, number]; leading: 0 | 1 | null }) {
  return (
    <View style={styles.sides}>
      {names.map((name, i) => (
        <View key={i} style={[styles.side, leading === i && styles.sideLeading]}>
          {labels && <Text style={styles.sideLabel}>{labels[i]}</Text>}
          <Text style={styles.sideName} numberOfLines={2}>{name}</Text>
          {values && <Text style={styles.sideValue}>{values[i]}</Text>}
        </View>
      ))}
    </View>
  );
}

type Cell = { text: string | number; strong?: boolean };

// Hole and par, then the figures, with the last column in plain text when `status` is set
function Table({ headings, rows, status }: { headings: string[]; rows: { key: number; cells: Cell[] }[]; status?: boolean }) {
  const isStatus = (i: number) => !!status && i === headings.length - 1;
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.headRow]}>
        {headings.map((heading, i) => <Text key={heading} style={[styles.headText, i < 2 ? styles.narrow : styles.number, isStatus(i) && styles.statusColumn]}>{heading}</Text>)}
      </View>
      {rows.map(row => (
        <View key={row.key} style={styles.row}>
          {row.cells.map((cell, i) => (
            <Text
              key={i}
              style={i === 0 ? [styles.hole, styles.narrow] : i === 1 ? [styles.par, styles.narrow]
                : isStatus(i) ? [styles.number, styles.statusColumn, styles.statusText, !cell.strong && styles.par]
                : [styles.figure, styles.number, cell.strong && styles.strong]}
            >
              {cell.text}
            </Text>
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
      <Text style={styles.title}>Match play</Text>
      <Text style={styles.note}>
        {sideA.length > 1 || sideB.length > 1 ? 'Best net score on each side wins the hole. ' : 'Lower net score wins the hole. '}
        {allowance < 100 ? `Handicaps at ${allowance}%, then strokes` : 'Strokes'} are the difference from the lowest in the match.
      </Text>
      <View style={styles.matchCard}>
        <Text style={styles.matchStatus}>{describeMatch(match, names[0], names[1])}</Text>
        <Sides labels={['Side A', 'Side B']} names={names} leading={match.lead > 0 ? 0 : match.lead < 0 ? 1 : null} />
      </View>
      <Table
        status
        headings={['Hole', 'Par', 'A net', 'B net', 'Match']}
        rows={match.holes.map(hole => ({
          key: hole.holeNumber,
          cells: [
            { text: hole.holeNumber },
            { text: hole.par || '-' },
            { text: hole.netA ?? '–', strong: hole.winner === 'A' },
            { text: hole.netB ?? '–', strong: hole.winner === 'B' },
            { text: !hole.winner ? '–' : hole.lead === 0 ? 'Level' : `${hole.lead > 0 ? 'A' : 'B'} ${Math.abs(hole.lead)} up`, strong: !!hole.winner },
          ],
        }))}
      />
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
      <Text style={styles.title}>{isTopX ? `Best ${plural(count, 'score')} per hole` : 'Team game'}</Text>
      <Text style={styles.note}>
        {isTopX ? `Stableford points, added up: ${rows.reduce((sum, row) => sum + row.best, 0)} so far.`
          : `Stableford points per team. ${totals[0] === totals[1] ? 'Teams level.' : `Team ${totals[0] > totals[1] ? 'A' : 'B'} leads by ${Math.abs(totals[0] - totals[1])}.`}`}
      </Text>
      {!isTopX && (
        <Sides
          names={[teamA.map(nameOf).join(', ') || 'Team A', teamB.map(nameOf).join(', ') || 'Team B']}
          values={totals}
          leading={totals[0] > totals[1] ? 0 : totals[1] > totals[0] ? 1 : null}
        />
      )}
      <Table
        headings={['Hole', 'Par', ...(isTopX ? ['Pts', 'Total'] : ['Team A', 'Team B'])]}
        rows={rows.map(row => {
          if (row.played) running += row.best;
          const value = (points: number) => (row.played ? points : '–');
          return {
            key: row.number,
            cells: [
              { text: row.number },
              { text: row.par || '-' },
              ...(isTopX
                ? [{ text: value(row.best) }, { text: value(running), strong: true }]
                : [{ text: value(row.a), strong: row.a > row.b }, { text: value(row.b), strong: row.b > row.a }]),
            ],
          };
        })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    padding: 12,
    gap: 10,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 26,
    fontWeight: '600',
    color: colors.ink,
    paddingHorizontal: 4,
  },
  note: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    paddingHorizontal: 4,
  },
  matchCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    gap: 12,
  },
  matchStatus: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '600',
    color: colors.green,
    textAlign: 'center',
  },
  sides: {
    flexDirection: 'row',
    gap: 10,
  },
  side: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sideLeading: {
    borderColor: colors.brass,
    borderWidth: 2,
    padding: 13,
  },
  sideLabel: {
    fontSize: 10,
    letterSpacing: 1.8,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.brass,
    marginBottom: 2,
  },
  sideName: {
    fontSize: 13,
    color: colors.muted,
  },
  sideValue: {
    fontFamily: fonts.display,
    fontSize: 36,
    fontWeight: '600',
    color: colors.ink,
  },
  table: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  headRow: {
    minHeight: 36,
    borderBottomColor: colors.border,
  },
  headText: {
    fontSize: 11,
    letterSpacing: 1.2,
    fontWeight: '600',
    color: colors.muted,
  },
  narrow: {
    width: 44,
  },
  number: {
    flex: 1,
    textAlign: 'right',
  },
  hole: {
    fontSize: 15,
    color: colors.ink,
  },
  par: {
    fontSize: 14,
    color: colors.muted,
  },
  figure: {
    fontFamily: fonts.display,
    fontSize: 19,
    fontWeight: '600',
    color: colors.muted,
  },
  strong: {
    color: colors.ink,
  },
  statusColumn: {
    flex: 0,
    flexBasis: 'auto',
    width: 64,
  },
  statusText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink,
  },
});
