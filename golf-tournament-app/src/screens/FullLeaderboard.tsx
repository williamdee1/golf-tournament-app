import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { playerStandings, formatAverage, formatToPar, RoundStats, TOP_ROUNDS } from '../utils/scoring';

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
  const standings = tournament ? playerStandings(tournament, courses) : [];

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
  const renderCourseTable = (title: string, cell: (round: RoundStats | null) => string, total: (s: any) => string, totalLabel: string) => (
    <>
      <Text style={[styles.sectionLabel, { marginTop: 24 }]}>{title}</Text>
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
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{tournamentName || tournament?.name}</Text>
        <Text style={styles.subtitle}>FULL LEADERBOARD</Text>
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.section}>
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, !!error && styles.errorText]} numberOfLines={2}>
              {loading ? 'Updating...' : error || 'Up to date'}
            </Text>
            <TouchableOpacity style={styles.refreshButton} onPress={load} disabled={loading} activeOpacity={0.7}>
              {loading ? <ActivityIndicator color="#1f7a47" size="small" /> : <Text style={styles.refreshText}>↻ Refresh</Text>}
            </TouchableOpacity>
          </View>

          {!tournament ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyText}>{loading ? 'Loading...' : 'No data available'}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.sectionLabel}>RANKINGS — TOP {TOP_ROUNDS} ROUNDS AVG</Text>
              <View style={styles.card}>
                <View style={[styles.row, styles.headerRow]}>
                  <Text style={[styles.headerText, { width: 28 }]}>#</Text>
                  <Text style={[styles.headerText, { flex: 1 }]}>Player</Text>
                  <Text style={[styles.headerText, { width: 76, textAlign: 'center' }]}>Top {TOP_ROUNDS} Avg</Text>
                  <Text style={[styles.headerText, { width: 56, textAlign: 'center' }]}>Birdies</Text>
                  <Text style={[styles.headerText, { width: 56, textAlign: 'center' }]}>To Par</Text>
                </View>
                {standings.map(({ player, average, roundsCounted, birdies, eagles, toPar }, index) => (
                  <View key={player.id} style={[styles.row, index % 2 === 1 && styles.rowAlt]}>
                    <Text style={[styles.rankText, { width: 28 }]}>{average !== null ? index + 1 : '—'}</Text>
                    <Text style={[styles.playerText, { flex: 1 }]} numberOfLines={1}>{player.username}</Text>
                    <View style={{ width: 76, alignItems: 'center' }}>
                      <Text style={styles.pointsText}>{formatAverage(average)}</Text>
                      {average !== null && roundsCounted < TOP_ROUNDS && (
                        <Text style={styles.thruText}>{roundsCounted}/{TOP_ROUNDS} rounds</Text>
                      )}
                    </View>
                    <Text style={[styles.birdieText, { width: 56, textAlign: 'center' }]}>{birdies}{eagles > 0 ? '*' : ''}</Text>
                    <Text style={[styles.toParText, { width: 56, textAlign: 'center' }]}>{formatToPar(toPar)}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.note}>
                Ranked on the average Stableford points of each player's best {TOP_ROUNDS} finished rounds. Rounds still in
                progress show "thru" and count once every hole has a score. * = an eagle or better. To Par covers every hole played.
              </Text>

              {courses.length > 0 && renderCourseTable(
                'STABLEFORD POINTS PER COURSE',
                round => (round ? String(round.points) : '-'),
                s => (s.totalPoints > 0 ? String(s.totalPoints) : '-'),
                'Total',
              )}

              {courses.length > 0 && renderCourseTable(
                'GROSS SCORES PER COURSE',
                round => (round ? String(round.gross) : '-'),
                s => formatToPar(s.toPar),
                'To Par',
              )}
              <Text style={styles.note}>
                Tap a score to see that scorecard. Guests only appear on each round's leaderboard.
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
    backgroundColor: '#f0f3f0',
  },
  header: {
    backgroundColor: '#062612',
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 24,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: -12,
    marginBottom: 4,
  },
  backButtonText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    fontWeight: '500',
  },
  title: {
    fontSize: 24,
    fontWeight: '300',
    color: 'white',
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.75)',
    letterSpacing: 2.5,
    fontWeight: '600',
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
    marginBottom: 12,
  },
  statusText: {
    flex: 1,
    fontSize: 13,
    color: '#666',
  },
  errorText: {
    color: '#c62828',
  },
  refreshButton: {
    minHeight: 40,
    minWidth: 96,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#2d9e5f',
  },
  refreshText: {
    color: '#1f7a47',
    fontSize: 14,
    fontWeight: '600',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1f7a47',
    letterSpacing: 2,
    marginBottom: 8,
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    marginBottom: 4,
  },
  splitTable: {
    flexDirection: 'row',
  },
  headerRow: {
    backgroundColor: '#062612',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ROW_HEIGHT,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  rowFlex: {
    flexDirection: 'row',
  },
  cell: {
    height: ROW_HEIGHT,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  centerCell: {
    alignItems: 'center',
  },
  rowAlt: {
    backgroundColor: '#f7f9f7',
  },
  headerText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
    letterSpacing: 0.3,
  },
  rankText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  playerText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1a2e1b',
  },
  pointsText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#064E3B',
  },
  birdieText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#c43e12',
  },
  toParText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f7a47',
  },
  courseValue: {
    fontSize: 15,
    color: '#333',
  },
  thruText: {
    fontSize: 11,
    color: '#666',
    marginTop: 1,
  },
  clickableText: {
    color: '#1565c0',
    textDecorationLine: 'underline',
  },
  note: {
    fontSize: 12,
    color: '#666',
    lineHeight: 17,
    marginTop: 8,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyText: {
    fontSize: 15,
    color: '#666',
  },
});
