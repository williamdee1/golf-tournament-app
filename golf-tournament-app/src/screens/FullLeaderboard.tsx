import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import RefreshNote from '../components/RefreshNote';
import { ClubHeader, ErrorBox, SectionHeader, Segment } from '../components/ui';
import { colors, radius } from '../theme';
import { AppNavigation, AppRoute } from '../navigation/types';
import { useTournament } from '../services/tournamentStore';
import {
  playerStandings, formatToPar, RoundStats, formatOf, formatValue, describeFormat, explainFormat, valueHeading, countedText, positionText, PlayerStanding,
} from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type CourseView = 'stableford' | 'gross' | 'net';

const NAME_WIDTH = 104;
const TOTAL_WIDTH = 58;
const MIN_COURSE_WIDTH = 64;
const ROW_HEIGHT = 52;
const HEAD_HEIGHT = 74;

export default function FullLeaderboard({ navigation, route, user, sessionToken }: Props) {
  const tournamentId = route.params.tournamentId || route.params.tournament?.id;
  const { tournament, loadedAt, isLoading, error, refresh } = useTournament(tournamentId, sessionToken);
  // Which score the per-course table shows; net only for net tournaments
  const [courseView, setCourseView] = useState<CourseView>('stableford');
  const [tableWidth, setTableWidth] = useState(0);

  if (!tournament) {
    return (
      <View style={styles.container}>
        <ClubHeader onBack={() => navigation.goBack()} title="Leaderboard" />
        <View style={{ paddingHorizontal: 12 }}>
          {isLoading ? <Text style={styles.note}>Loading...</Text> : <ErrorBox message={error?.message || 'Could not load the leaderboard.'} onRetry={refresh} />}
        </View>
      </View>
    );
  }

  const courses: any[] = tournament.courses || [];
  const format = formatOf(tournament);
  const standings = playerStandings(tournament, courses);

  // A player's average score to par per finished round (gross, or net of handicap strokes)
  const averageToPar = (rounds: (RoundStats | null)[], key: 'toPar' | 'netToPar'): string => {
    const finished = rounds.filter((round): round is RoundStats => !!round && round.complete);
    if (finished.length === 0) return '–';
    const average = Math.round((finished.reduce((sum, round) => sum + round[key], 0) / finished.length) * 10) / 10;
    return average === 0 ? 'E' : `${average > 0 ? '+' : '-'}${Math.abs(average).toFixed(1)}`;
  };

  const courseViews: { key: CourseView; label: string }[] = [
    { key: 'stableford', label: 'Stableford' },
    { key: 'gross', label: 'Gross' },
    ...(format.scoring === 'net' ? [{ key: 'net' as const, label: 'Net' }] : []),
  ];
  const table: { cell: (round: RoundStats) => string; totalLabel: string; total: (standing: PlayerStanding) => string; note: string } =
    courseView === 'stableford'
      ? { cell: round => String(round.points), totalLabel: 'Total', total: st => (st.totalPoints > 0 ? String(st.totalPoints) : '–'), note: 'Stableford points on each course.' }
      : courseView === 'gross'
      ? { cell: round => String(round.gross), totalLabel: 'Avg to par', total: st => averageToPar(st.rounds, 'toPar'), note: 'Gross score on each course, and the average to par per finished round.' }
      : { cell: round => formatToPar(round.netToPar), totalLabel: 'Avg net', total: st => averageToPar(st.rounds, 'netToPar'), note: 'Net score to par on each course, and the average per finished round.' };
  // Courses share the space between the names and the total, and only scroll once they'd be too narrow
  const courseWidth = Math.max(MIN_COURSE_WIDTH, Math.floor((tableWidth - NAME_WIDTH - TOTAL_WIDTH - 2) / Math.max(1, courses.length)));

  const openStats = (player: any) => navigation.navigate('PlayerStats', { playerId: player.id, playerName: player.username });

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} title="Leaderboard" meta={tournament.name} />
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>
        <View style={styles.card}>
          <View style={[styles.row, styles.headRow]}>
            <Text style={[styles.headText, styles.position]}>Pos</Text>
            <Text style={[styles.headText, { flex: 1 }]}>Player</Text>
            <Text style={[styles.headText, styles.number]}>Avg to par</Text>
            <Text style={[styles.headText, styles.number]}>Birdies</Text>
            <Text style={[styles.headText, styles.numberWide]}>{valueHeading(format)}</Text>
          </View>
          {standings.map(standing => (
            <TouchableOpacity
              key={standing.player.id}
              style={[styles.row, standing.player.id === user?.id && styles.mine]}
              onPress={() => openStats(standing.player)}
              accessibilityRole="button"
              accessibilityLabel={`${standing.player.username}, stats`}
              activeOpacity={0.7}
            >
              <Text style={[styles.text, styles.position]}>{positionText(standing)}</Text>
              <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>{standing.player.username}</Text>
              <Text style={[styles.text, styles.number]}>{averageToPar(standing.rounds, 'toPar')}</Text>
              <Text style={[styles.text, styles.number]}>{standing.birdies}{standing.eagles > 0 ? '*' : ''}</Text>
              <View style={styles.numberWide}>
                <Text style={styles.result}>{standing.value === null ? '–' : formatValue(standing.value, format)}</Text>
                {standing.value !== null && <Text style={styles.small}>{countedText(standing.roundsCounted, format)}</Text>}
              </View>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.note}>
          {describeFormat(format)}. {explainFormat(format)} T means tied, and * an eagle or better. Tap a player for their stats.
        </Text>
        <RefreshNote loadedAt={loadedAt} error={error} live={tournament.status !== 'completed'} />

        {courses.length > 0 && (
          <View style={{ marginTop: 28 }}>
            <SectionHeader title="By course" />
            <Segment options={courseViews} value={courseView} onChange={setCourseView} style={{ marginBottom: 10 }} />
            {/* Names and totals stay put; the courses between them scroll if there are too many to fit */}
            <View style={[styles.card, { flexDirection: 'row' }]} onLayout={e => setTableWidth(e.nativeEvent.layout.width)}>
              <View style={{ width: NAME_WIDTH }}>
                <View style={[styles.cell, styles.headCell]}><Text style={styles.headText}>Player</Text></View>
                {standings.map(({ player }) => (
                  <View key={player.id} style={styles.cell}><Text style={styles.name} numberOfLines={2}>{player.username}</Text></View>
                ))}
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }}>
                <View>
                  <View style={{ flexDirection: 'row' }}>
                    {courses.map(course => (
                      <View key={course.id} style={[styles.cell, styles.headCell, styles.courseCell, { width: courseWidth }]}>
                        <Text style={styles.courseName} numberOfLines={4}>{course.name}</Text>
                      </View>
                    ))}
                  </View>
                  {standings.map(standing => (
                    <View key={standing.player.id} style={{ flexDirection: 'row' }}>
                      {standing.rounds.map((round, i) => (
                        <TouchableOpacity
                          key={courses[i].id}
                          style={[styles.cell, styles.courseCell, { width: courseWidth }]}
                          onPress={() => navigation.navigate('CourseScorecard', { tournamentId, courseId: courses[i].id, viewingPlayer: standing.player })}
                          disabled={!round}
                          accessibilityRole="button"
                          accessibilityLabel={`${standing.player.username} at ${courses[i].name}`}
                          activeOpacity={0.7}
                        >
                          <Text style={[styles.score, !round && { color: colors.placeholder }]}>{round ? table.cell(round) : '–'}</Text>
                          {!!round && !round.complete && <Text style={styles.small}>thru {round.holesPlayed}</Text>}
                        </TouchableOpacity>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
              <View style={styles.totalColumn}>
                <View style={[styles.cell, styles.headCell, styles.courseCell]}><Text style={[styles.headText, { textAlign: 'center' }]}>{table.totalLabel}</Text></View>
                {standings.map(standing => (
                  <View key={standing.player.id} style={[styles.cell, styles.courseCell]}><Text style={styles.total}>{table.total(standing)}</Text></View>
                ))}
              </View>
            </View>
            <Text style={styles.note}>{table.note} Tap a score to see the card. Guests are on each round's own leaderboard.</Text>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 54,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headRow: {
    minHeight: 40,
    backgroundColor: colors.surfaceSunk,
  },
  mine: {
    backgroundColor: colors.greenSoft,
  },
  headText: {
    fontSize: 13,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.muted,
  },
  position: {
    width: 30,
  },
  number: {
    width: 48,
    textAlign: 'right',
  },
  numberWide: {
    width: 58,
    textAlign: 'right',
    alignItems: 'flex-end',
  },
  text: {
    fontSize: 15,
    color: colors.ink,
  },
  name: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '600',
    color: colors.ink,
  },
  result: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  small: {
    fontSize: 12,
    color: colors.muted,
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 10,
  },
  cell: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    paddingLeft: 12,
    paddingRight: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headCell: {
    height: HEAD_HEIGHT,
    backgroundColor: colors.surfaceSunk,
  },
  courseCell: {
    alignItems: 'center',
    paddingLeft: 4,
  },
  courseName: {
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
  score: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  totalColumn: {
    width: TOTAL_WIDTH,
    borderLeftWidth: 1,
    borderLeftColor: colors.border,
  },
  total: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
});
