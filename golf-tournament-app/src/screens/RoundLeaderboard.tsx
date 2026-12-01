import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import Text from '../components/Text';
import { ClubHeader } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { roundStats, formatToPar, formatOf } from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

export default function RoundLeaderboard({ navigation, route, sessionToken }: Props) {
  const { tournamentId, course, tournamentName } = route.params;
  const [tournament, setTournament] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(API_ENDPOINTS.tournamentDetail(tournamentId), {
        headers: { 'Authorization': `Bearer ${sessionToken}` },
      });
      const data = await response.json();
      if (data.success) setTournament(data.tournament);
      else setError(data.error || 'Could not load the leaderboard.');
    } catch (err) {
      setError('No connection. Check your signal and try again.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const buildPlayerStats = (name: string, id: string, courseScores: any, courseHandicap: number, isGuest = false) => {
    const stats = roundStats(course.holes || [], courseScores, courseHandicap);
    const thru = stats.holesPlayed === 0 ? '-' : stats.complete ? 'F' : String(stats.holesPlayed);
    const toParText = stats.holesPlayed === 0 ? '-' : formatToPar(stats.toPar);
    return { name, id, pts: stats.points, toPar: stats.toPar, netToPar: stats.netToPar, holesCompleted: stats.holesPlayed, toParText, thru, isGuest, courseScores, courseHandicap };
  };

  const playerData = (tournament?.players || []).map((player: any) => {
    const courseScores = tournament.scores?.[player.id]?.[course.id] || {};
    const courseHandicap = tournament.handicaps?.[player.id]?.[course.id] ?? 0;
    return buildPlayerStats(player.username, player.id, courseScores, courseHandicap, false);
  });

  // Add guest players from scorecards for this course
  const seenGuestIds = new Set<string>();
  (tournament?.scorecards || [])
    .filter((sc: any) => sc.courseId === course.id)
    .forEach((sc: any) => {
      (sc.guestPlayers || []).forEach((guest: any) => {
        if (seenGuestIds.has(guest.id)) return;
        seenGuestIds.add(guest.id);
        const courseScores = sc.guestScores?.[guest.id] || {};
        const courseHandicap = sc.guestHandicaps?.[guest.id] ?? 0;
        playerData.push(buildPlayerStats(`${guest.name} (G)`, guest.id, courseScores, courseHandicap, true));
      });
    });

  const goToScorecard = (entry: any) => {
    if (entry.holesCompleted === 0) return;
    navigation.navigate('CourseScorecard', {
      course,
      tournamentId,
      tournamentName,
      viewingPlayer: { id: entry.id, username: entry.name },
      ...(entry.isGuest && {
        preloadedScores: entry.courseScores,
        preloadedHandicap: entry.courseHandicap,
      }),
    });
  };

  // Ranked the way the tournament is scored: most points, or fewest strokes to par (net or gross)
  const format = formatOf(tournament);
  const rankValue = (entry: any) => format.scoring === 'stableford' ? -entry.pts : format.scoring === 'net' ? entry.netToPar : entry.toPar;

  // Sort: started players first (best first), then unstarted
  playerData.sort((a: any, b: any) => {
    if (a.holesCompleted === 0 && b.holesCompleted === 0) return 0;
    if (a.holesCompleted === 0) return 1;
    if (b.holesCompleted === 0) return -1;
    if (rankValue(a) !== rankValue(b)) return rankValue(a) - rankValue(b);
    return b.holesCompleted - a.holesCompleted;
  });

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} eyebrow="ROUND LEADERBOARD" title={course.name} meta={tournamentName} />

      {loading && !tournament ? (
        <View style={styles.loadingState}>
          <ActivityIndicator color={colors.green} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, !!error && styles.errorText]}>
              {loading ? 'Updating...' : error || 'Tap a player to see their card'}
            </Text>
            <TouchableOpacity style={styles.refreshButton} onPress={load} disabled={loading} activeOpacity={0.7}>
              {loading ? <ActivityIndicator color={colors.green} size="small" /> : <Text style={styles.refreshText}>{error ? 'Retry' : '↻ Refresh'}</Text>}
            </TouchableOpacity>
          </View>

          {tournament && (
            <View style={styles.card}>
              <View style={[styles.row, styles.headerRow]}>
                <Text style={[styles.headerText, { width: 28 }]}>#</Text>
                <Text style={[styles.headerText, { flex: 1 }]}>Player</Text>
                <Text style={[styles.headerText, { width: 44, textAlign: 'center' }]}>Thru</Text>
                <Text style={[styles.headerText, { width: 60, textAlign: 'center' }]}>To Par</Text>
                <Text style={[styles.headerText, { width: 52, textAlign: 'center' }]}>{format.scoring === 'net' ? 'Net' : 'Pts'}</Text>
              </View>

              {playerData.length === 0 && (
                <View style={styles.row}>
                  <Text style={styles.mutedText}>No players yet</Text>
                </View>
              )}

              {playerData.map((entry: any, index: number) => (
                <TouchableOpacity
                  key={entry.id}
                  style={[styles.row, index % 2 === 1 && styles.rowAlt]}
                  onPress={() => goToScorecard(entry)}
                  disabled={entry.holesCompleted === 0}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.rankText, { width: 28 }]}>
                    {entry.holesCompleted > 0 ? index + 1 : '—'}
                  </Text>
                  <Text style={[styles.playerText, { flex: 1 }]} numberOfLines={1}>{entry.name}</Text>
                  <Text style={[styles.mutedText, { width: 44, textAlign: 'center' }]}>{entry.thru}</Text>
                  <Text style={[
                    styles.toParText,
                    { width: 60, textAlign: 'center' },
                    entry.holesCompleted === 0 && styles.mutedText,
                  ]}>
                    {entry.toParText}
                  </Text>
                  <Text style={[
                    styles.pointsText,
                    { width: 52, textAlign: 'center' },
                    entry.holesCompleted === 0 && styles.mutedText,
                  ]}>
                    {entry.holesCompleted > 0 ? (format.scoring === 'net' ? formatToPar(entry.netToPar) : entry.pts) : '-'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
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
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  headerRow: {
    backgroundColor: colors.surfaceSunk,
    minHeight: 40,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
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
  mutedText: {
    fontSize: 13,
    color: colors.muted,
  },
  toParText: {
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.green,
  },
  pointsText: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
  },
});
