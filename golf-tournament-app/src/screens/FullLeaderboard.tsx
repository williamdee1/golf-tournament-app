import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import Text from '../components/Text';
import { ClubHeader } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { playerStandings, formatToPar, RoundStats, formatOf, formatValue, describeFormat, explainFormat, valueHeading, countedText } from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

const NAME_WIDTH = 116;
const COURSE_WIDTH = 108;
const TOTAL_WIDTH = 72;
const ROW_HEIGHT = 52;

export default function FullLeaderboard({ navigation, route, sessionToken }: Props) {
  const { tournamentId: paramTournamentId, tournamentName } = route.params;
  // The tournament passed in shows straight away; the latest copy replaces it once loaded
  const [tournament, setTournament] = useState<any>(route.params.tournament || null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const tournamentId = paramTournamentId || route.params.tournament?.id;

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(API_ENDPOINTS.tournamentDetail(tournamentId), {
        headers: { 'Authorization': `Bearer ${sessionToken}` },
      });
      const data = await response.json();
      if (data.success) setTournament(data.tournament);
      else setError(data.error || 'Could not load the latest scores.');
    } catch (err) {
      setError('No connection, so these may not be the latest scores.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const courses: any[] = tournament?.courses || [];
  const format = formatOf(tournament);
  const standings = tournament ? playerStandings(tournament, courses) : [];
  // Which score the per-course table shows; net only for net tournaments
  const [courseView, setCourseView] = useState<'stableford' | 'gross' | 'net'>('stableford');
  const courseViews: { key: 'stableford' | 'gross' | 'net'; label: string }[] = [
    { key: 'stableford', label: 'Stableford' },
    { key: 'gross', label: 'Gross' },
    ...(format.scoring === 'net' ? [{ key: 'net' as const, label: 'Net' }] : []),
  ];

  // A player's average score to par per finished round (gross, or net of handicap strokes)
  const averageToPar = (rounds: (RoundStats | null)[], key: 'toPar' | 'netToPar'): string => {
    const finished = rounds.filter((round): round is RoundStats => !!round && round.complete);
    if (finished.length === 0) return '-';
    const average = Math.round((finished.reduce((sum, round) => sum + round[key], 0) / finished.length) * 10) / 10;
    return average === 0 ? 'E' : `${average > 0 ? '+' : '-'}${Math.abs(average).toFixed(1)}`;
  };

  const openScorecard = (player: any, courseIndex: number) => {
    const course = courses[courseIndex];
    navigation.navigate('CourseScorecard', {
      course,
      tournamentId,
      tournamentName,
      selectedTeeIndex: tournament?.courseSettings?.[course.id]?.selectedTeeIndex || 0,
      viewingPlayer: player,
    });
  };

  // Player names stay put while the course columns scroll sideways
  const renderCourseTable = (cell: (round: RoundStats | null) => string, total: (s: any) => string, totalLabel: string) => (
    <>
      <View style={styles.perCourseHeader}>
        <Text style={[styles.sectionLabel, { marginBottom: 0 }]}>PER COURSE</Text>
        <View style={styles.segment}>
          {courseViews.map(view => (
            <TouchableOpacity
              key={view.key}
              style={[styles.segmentItem, courseView === view.key && styles.segmentItemActive]}
              onPress={() => setCourseView(view.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.segmentText, courseView === view.key && styles.segmentTextActive]}>{view.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
      <View style={[styles.card, styles.splitTable]}>
        <View style={{ width: NAME_WIDTH }}>
          <View style={[styles.cell, styles.headerRow, { width: NAME_WIDTH }]}>
            <Text style={styles.headerText}>Player</Text>
          </View>
          {standings.map(({ player }, index) => (
            <View key={player.id} style={[styles.cell, index % 2 === 1 && styles.rowAlt, { width: NAME_WIDTH }]}>
              <Text style={styles.playerText} numberOfLines={2}>{player.username}</Text>
            </View>
          ))}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator style={{ flex: 1 }}>
          <View>
            <View style={[styles.rowFlex, styles.headerRow]}>
              {courses.map(course => (
                <View key={course.id} style={[styles.cell, styles.centerCell, { width: COURSE_WIDTH }]}>
                  <Text style={[styles.headerText, { textAlign: 'center' }]} numberOfLines={2}>{course.name}</Text>
                </View>
              ))}
              <View style={[styles.cell, styles.centerCell, { width: TOTAL_WIDTH }]}>
                <Text style={styles.headerText}>{totalLabel}</Text>
              </View>
            </View>
            {standings.map((standing, index) => (
              <View key={standing.player.id} style={[styles.rowFlex, index % 2 === 1 && styles.rowAlt]}>
                {standing.rounds.map((round, i) => (
                  <TouchableOpacity
                    key={courses[i].id}
                    style={[styles.cell, styles.centerCell, { width: COURSE_WIDTH }]}
                    onPress={() => openScorecard(standing.player, i)}
                    disabled={!round}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.courseValue, !!round && styles.clickableText]}>{cell(round)}</Text>
                    {!!round && !round.complete && <Text style={styles.thruText}>thru {round.holesPlayed}</Text>}
                  </TouchableOpacity>
                ))}
                <View style={[styles.cell, styles.centerCell, { width: TOTAL_WIDTH }]}>
                  <Text style={styles.pointsText}>{total(standing)}</Text>
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    </>
  );

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} eyebrow="FULL LEADERBOARD" title={tournamentName || tournament?.name || ''} />

      <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.section}>
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, !!error && styles.errorText]} numberOfLines={2}>
              {loading ? 'Updating...' : error || 'Up to date'}
            </Text>
            <TouchableOpacity style={styles.refreshButton} onPress={load} disabled={loading} activeOpacity={0.7}>
              {loading ? <ActivityIndicator color={colors.green} size="small" /> : <Text style={styles.refreshText}>↻ Refresh</Text>}
            </TouchableOpacity>
          </View>

          {!tournament ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>{loading ? 'Loading...' : 'No data available'}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.sectionLabel}>RANKINGS — {describeFormat(format).toUpperCase()}</Text>
              <View style={styles.card}>
                <View style={[styles.row, styles.headerRow]}>
                  <Text style={[styles.headerText, { width: 28 }]}>#</Text>
                  <Text style={[styles.headerText, { flex: 1 }]}>Player</Text>
                  <Text style={[styles.headerText, { width: 76, textAlign: 'center' }]}>{valueHeading(format)}</Text>
                  <Text style={[styles.headerText, { width: 56, textAlign: 'center' }]}>Birdies</Text>
                  <Text style={[styles.headerText, { width: 56, textAlign: 'center' }]}>Avg to par</Text>
                </View>
                {standings.map(({ player, value, roundsCounted, birdies, eagles, rounds }, index) => (
                  <View key={player.id} style={[styles.row, index % 2 === 1 && styles.rowAlt]}>
                    <Text style={[styles.rankText, { width: 28 }]}>{value !== null ? index + 1 : '—'}</Text>
                    <Text style={[styles.playerText, { flex: 1 }]} numberOfLines={1}>{player.username}</Text>
                    <View style={{ width: 76, alignItems: 'center' }}>
                      <Text style={styles.pointsText}>{formatValue(value, format)}</Text>
                      {value !== null && (
                        <Text style={styles.thruText}>{countedText(roundsCounted, format)}</Text>
                      )}
                    </View>
                    <Text style={[styles.birdieText, { width: 56, textAlign: 'center' }]}>{birdies}{eagles > 0 ? '*' : ''}</Text>
                    <Text style={[styles.toParText, { width: 56, textAlign: 'center' }]}>{averageToPar(rounds, 'toPar')}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.note}>
                {explainFormat(format)} Rounds still in progress show "thru". * = an eagle or better. Avg to par is the gross score per finished round.
              </Text>

              {courses.length > 0 && courseView === 'stableford' && renderCourseTable(
                round => (round ? String(round.points) : '-'),
                st => (st.totalPoints > 0 ? String(st.totalPoints) : '-'),
                'Total',
              )}
              {courses.length > 0 && courseView === 'gross' && renderCourseTable(
                round => (round ? String(round.gross) : '-'),
                st => averageToPar(st.rounds, 'toPar'),
                'Avg',
              )}
              {courses.length > 0 && courseView === 'net' && renderCourseTable(
                round => (round ? formatToPar(round.netToPar) : '-'),
                st => averageToPar(st.rounds, 'netToPar'),
                'Avg',
              )}
              <Text style={styles.note}>
                {courseView === 'stableford' ? 'Stableford points per course, and the total.' : courseView === 'gross' ? 'Gross score per course, and the average to par per finished round.' : 'Net score to par per course, and the average per finished round.'} Tap a score to see that scorecard. Guests only appear on each round's leaderboard.
              </Text>
            </>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
  },
  scroll: {
    flex: 1,
  },
  section: {
    padding: 16,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    color: colors.muted,
  },
  errorText: {
    color: colors.danger,
  },
  refreshButton: {
    minHeight: 40,
    minWidth: 104,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.green,
  },
  refreshText: {
    color: colors.green,
    fontSize: 14,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    letterSpacing: 2.5,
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
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSunk,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
  },
  segmentItem: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.green,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  segmentTextActive: {
    color: colors.cream,
  },
  splitTable: {
    flexDirection: 'row',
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
  rowFlex: {
    flexDirection: 'row',
  },
  cell: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  centerCell: {
    alignItems: 'center',
  },
  rowAlt: {},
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
  note: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginTop: 8,
    paddingHorizontal: 6,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyText: {
    fontSize: 15,
    color: colors.muted,
  },
});
