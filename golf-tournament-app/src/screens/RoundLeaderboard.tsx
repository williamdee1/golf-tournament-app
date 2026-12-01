import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { roundStats, formatToPar } from '../utils/scoring';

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
    return { name, id, pts: stats.points, holesCompleted: stats.holesPlayed, toParText, thru, isGuest, courseScores, courseHandicap };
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

  // Sort: started players first (by pts desc), then unstarted
  playerData.sort((a: any, b: any) => {
    if (a.holesCompleted === 0 && b.holesCompleted === 0) return 0;
    if (a.holesCompleted === 0) return 1;
    if (b.holesCompleted === 0) return -1;
    if (b.pts !== a.pts) return b.pts - a.pts;
    return b.holesCompleted - a.holesCompleted;
  });

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{course.name}</Text>
        <Text style={styles.subtitle}>ROUND LEADERBOARD</Text>
      </View>

      {loading && !tournament ? (
        <View style={styles.loadingState}>
          <ActivityIndicator color="#2d9e5f" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, !!error && styles.errorText]}>
              {loading ? 'Updating...' : error || 'Tap a player to see their card'}
            </Text>
            <TouchableOpacity style={styles.refreshButton} onPress={load} disabled={loading} activeOpacity={0.7}>
              {loading ? <ActivityIndicator color="#1f7a47" size="small" /> : <Text style={styles.refreshText}>{error ? 'Retry' : '↻ Refresh'}</Text>}
            </TouchableOpacity>
          </View>

          {tournament && (
            <View style={styles.card}>
              <View style={[styles.row, styles.headerRow]}>
                <Text style={[styles.headerText, { width: 28 }]}>#</Text>
                <Text style={[styles.headerText, { flex: 1 }]}>Player</Text>
                <Text style={[styles.headerText, { width: 44, textAlign: 'center' }]}>Thru</Text>
                <Text style={[styles.headerText, { width: 60, textAlign: 'center' }]}>To Par</Text>
                <Text style={[styles.headerText, { width: 52, textAlign: 'center' }]}>Pts</Text>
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
                    {entry.holesCompleted > 0 ? entry.pts : '-'}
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
    fontSize: 22,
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
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  headerRow: {
    backgroundColor: '#062612',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  rowAlt: {
    backgroundColor: '#f7f9f7',
  },
  headerText: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
    letterSpacing: 0.5,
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
  mutedText: {
    fontSize: 13,
    color: '#767676',
  },
  toParText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1f7a47',
  },
  pointsText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#064E3B',
  },
});
