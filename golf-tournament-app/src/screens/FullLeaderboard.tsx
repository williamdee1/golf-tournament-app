import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import RefreshNote from '../components/RefreshNote';
import { ClubHeader, ErrorBox, Segment } from '../components/ui';
import { colors, fonts, radius } from '../theme';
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

const NAME_WIDTH = 100;
const TOTAL_WIDTH = 58;
const MIN_COURSE_WIDTH = 64;
const ROW_HEIGHT = 54;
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
        <ClubHeader onBack={() => navigation.goBack()} eyebrow="Full leaderboard" title={route.params.tournamentName || 'Leaderboard'} />
        <View style={{ paddingHorizontal: 16 }}>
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
      ? { cell: round => String(round.gross), totalLabel: 'Avg', total: st => averageToPar(st.rounds, 'toPar'), note: 'Gross score on each course, and the average to par per finished round.' }
      : { cell: round => formatToPar(round.netToPar), totalLabel: 'Avg', total: st => averageToPar(st.rounds, 'netToPar'), note: 'Net score to par on each course, and the average per finished round.' };
  // Courses share the space between the names and the total, and only scroll once they'd be too narrow
  const courseWidth = Math.max(MIN_COURSE_WIDTH, (tableWidth - NAME_WIDTH - TOTAL_WIDTH) / Math.max(1, courses.length));

  const openStats = (player: any) => navigation.navigate('PlayerStats', { playerId: player.id, playerName: player.username });

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} eyebrow="Full leaderboard" title={tournament.name} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Text style={styles.sectionLabel} accessibilityRole="header">Rankings — {describeFormat(format)}</Text>
        <View style={styles.card}>
          <View style={[styles.row, styles.headerRow]}>
            <Text style={[styles.headerText, styles.position]}>#</Text>
            <Text style={[styles.headerText, { flex: 1 }]}>Player</Text>
            <Text style={[styles.headerText, styles.numberWide]}>{valueHeading(format)}</Text>
            <Text style={[styles.headerText, styles.number]}>Birdies</Text>
            <Text style={[styles.headerText, styles.number]}>Avg to par</Text>
          </View>
          {standings.map(standing => (
            <TouchableOpacity
              key={standing.player.id}
              style={styles.row}
              onPress={() => openStats(standing.player)}
              accessibilityRole="button"
              accessibilityLabel={`${standing.player.username}, stats`}
              activeOpacity={0.7}
            >
              <Text style={[styles.rankText, styles.position]}>{positionText(standing)}</Text>
              <Text style={[styles.playerText, { flex: 1 }]} numberOfLines={2}>{standing.player.username}</Text>
              <View style={[styles.numberWide, { alignItems: 'center' }]}>
                <Text style={styles.pointsText}>{formatValue(standing.value, format)}</Text>
                {standing.value !== null && <Text style={styles.thruText}>{countedText(standing.roundsCounted, format)}</Text>}
              </View>
              <Text style={[styles.birdieText, styles.number]}>{standing.birdies}{standing.eagles > 0 ? '*' : ''}</Text>
              <Text style={[styles.toParText, styles.number]}>{averageToPar(standing.rounds, 'toPar')}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.note}>
          {explainFormat(format)} T = tied, * = an eagle or better. Avg to par is the gross score per finished round. Tap a player for their stats.
        </Text>
        <RefreshNote loadedAt={loadedAt} error={error} live={tournament.status !== 'completed'} />

        {courses.length > 0 && (
          <View>
            <View style={styles.perCourseHeader}>
              <Text style={[styles.sectionLabel, { marginBottom: 0 }]} accessibilityRole="header">Per course</Text>
              <Segment hug options={courseViews} value={courseView} onChange={setCourseView} />
            </View>
            {/* Names and totals stay put; the courses between them scroll if there are too many to fit */}
            <View style={[styles.card, { flexDirection: 'row' }]} onLayout={e => setTableWidth(e.nativeEvent.layout.width)}>
              <View style={{ width: NAME_WIDTH }}>
                <View style={[styles.cell, styles.headCell]}><Text style={styles.headerText}>Player</Text></View>
                {standings.map(({ player }) => (
                  <View key={player.id} style={styles.cell}><Text style={styles.playerText} numberOfLines={2}>{player.username}</Text></View>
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
                          <Text style={[styles.courseValue, !!round && styles.clickableText]}>{round ? table.cell(round) : '-'}</Text>
                          {!!round && !round.complete && <Text style={styles.thruText}>thru {round.holesPlayed}</Text>}
                        </TouchableOpacity>
                      ))}
                    </View>
                  ))}
                </View>
              </ScrollView>
              <View style={styles.totalColumn}>
                <View style={[styles.cell, styles.headCell, styles.courseCell]}><Text style={styles.headerText}>{table.totalLabel}</Text></View>
                {standings.map(standing => (
                  <View key={standing.player.id} style={[styles.cell, styles.courseCell]}><Text style={styles.pointsText}>{table.total(standing)}</Text></View>
                ))}
              </View>
            </View>
            <Text style={styles.note}>{table.note} Tap a score to see that scorecard. Guests only appear on each round's leaderboard.</Text>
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
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    letterSpacing: 2.5,
    textTransform: 'uppercase',
    marginBottom: 8,
    paddingHorizontal: 6,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 4,
  },
  perCourseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 24,
    marginBottom: 10,
    paddingLeft: 6,
    gap: 10,
  },
  headerRow: {
    backgroundColor: colors.surfaceSunk,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ROW_HEIGHT,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  position: {
    width: 34,
  },
  number: {
    width: 52,
    textAlign: 'center',
  },
  numberWide: {
    width: 72,
    textAlign: 'center',
  },
  headerText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    letterSpacing: 0.6,
  },
  rankText: {
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.muted,
  },
  playerText: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.ink,
  },
  pointsText: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  birdieText: {
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: '#A3322A',
  },
  toParText: {
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.green,
  },
  courseValue: {
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.ink,
  },
  thruText: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 1,
  },
  clickableText: {
    color: colors.brass,
    textDecorationLine: 'underline',
  },
  cell: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  headCell: {
    height: HEAD_HEIGHT,
    backgroundColor: colors.surfaceSunk,
  },
  courseCell: {
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  courseName: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
  totalColumn: {
    width: TOTAL_WIDTH,
  },
  note: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginTop: 8,
    paddingHorizontal: 6,
  },
});
