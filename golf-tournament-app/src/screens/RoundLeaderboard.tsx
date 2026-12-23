import React from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import RefreshNote from '../components/RefreshNote';
import { ClubHeader, ErrorBox } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { AppNavigation, AppRoute } from '../navigation/types';
import { useTournament } from '../services/tournamentStore';
import { roundStats, RoundStats, formatToPar, formatOf, roundValue, higherIsBetter } from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type Entry = { id: string; name: string; round: RoundStats };

// Everyone's round on one course, guests included
export default function RoundLeaderboard({ navigation, route, user, sessionToken }: Props) {
  const { tournamentId } = route.params;
  const courseId = route.params.courseId || route.params.course?.id;
  const { tournament, loadedAt, isLoading, error, refresh } = useTournament(tournamentId, sessionToken);
  const course = (tournament?.courses || []).find((c: any) => c.id === courseId);
  const format = formatOf(tournament);

  const entries: Entry[] = !course ? [] : [
    ...tournament.players.map((player: any) => ({
      id: player.id,
      name: player.username,
      round: roundStats(course.holes || [], tournament.scores?.[player.id]?.[course.id], tournament.handicaps?.[player.id]?.[course.id]),
    })),
    ...(tournament.scorecards || []).filter((sc: any) => sc.courseId === course.id).flatMap((sc: any) =>
      (sc.guestPlayers || []).map((guest: any) => ({
        id: guest.id,
        name: `${guest.name} (guest)`,
        round: roundStats(course.holes || [], sc.guestScores?.[guest.id], sc.guestHandicaps?.[guest.id]),
      }))),
  ];

  // Ranked the way the tournament is scored, best first; level players share a position
  const valueOf = (entry: Entry) => roundValue(entry.round, format.scoring);
  const started = entries.filter(entry => entry.round.holesPlayed > 0)
    .sort((a, b) => (higherIsBetter(format.scoring) ? valueOf(b) - valueOf(a) : valueOf(a) - valueOf(b)) || b.round.holesPlayed - a.round.holesPlayed);
  const waiting = entries.filter(entry => entry.round.holesPlayed === 0);
  const positionOf = (entry: Entry) => {
    const level = started.filter(other => valueOf(other) === valueOf(entry));
    return `${level.length > 1 ? 'T' : ''}${started.indexOf(level[0]) + 1}`;
  };
  const isNet = format.scoring === 'net';

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} eyebrow="Round leaderboard" title={course?.name || ''} meta={tournament?.name} />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {!course && (tournament || !isLoading) && (
          <ErrorBox message={tournament ? 'This course has been removed from the tournament.' : error?.message || 'Could not load the leaderboard.'} onRetry={tournament ? undefined : refresh} />
        )}
        {!course && isLoading && <Text style={styles.note}>Loading...</Text>}
        {!!course && (
          <>
            <View style={styles.card}>
              <View style={[styles.row, styles.headerRow]}>
                <Text style={[styles.headerText, styles.position]}>#</Text>
                <Text style={[styles.headerText, { flex: 1 }]}>Player</Text>
                <Text style={[styles.headerText, styles.thru]}>Thru</Text>
                <Text style={[styles.headerText, styles.toPar]}>To Par</Text>
                <Text style={[styles.headerText, styles.points]}>{isNet ? 'Net' : 'Pts'}</Text>
              </View>
              {started.map(entry => (
                <TouchableOpacity
                  key={entry.id}
                  style={styles.row}
                  onPress={() => navigation.navigate('CourseScorecard', { tournamentId, courseId: course.id, viewingPlayer: { id: entry.id, username: entry.name } })}
                  accessibilityRole="button"
                  activeOpacity={0.7}
                >
                  <Text style={[styles.rankText, styles.position]}>{positionOf(entry)}</Text>
                  <Text style={[styles.playerText, { flex: 1 }]} numberOfLines={2}>{entry.name}</Text>
                  <Text style={[styles.mutedText, styles.thru]}>{entry.round.complete ? 'F' : entry.round.holesPlayed}</Text>
                  <Text style={[styles.toParText, styles.toPar]}>{formatToPar(entry.round.toPar)}</Text>
                  <Text style={[styles.pointsText, styles.points]}>{isNet ? formatToPar(entry.round.netToPar) : entry.round.points}</Text>
                </TouchableOpacity>
              ))}
              {waiting.map(entry => (
                <View key={entry.id} style={styles.row}>
                  <Text style={[styles.rankText, styles.position]}>–</Text>
                  <Text style={[styles.playerText, { flex: 1 }]} numberOfLines={2}>{entry.name}</Text>
                  <Text style={styles.mutedText}>Not started</Text>
                </View>
              ))}
            </View>
            {started.length > 0 && <Text style={styles.note}>Tap a player to see their card.</Text>}
            <RefreshNote loadedAt={loadedAt} error={error} live={tournament.status !== 'completed'} />
          </>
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
  position: {
    width: 32,
  },
  thru: {
    width: 44,
    textAlign: 'center',
  },
  toPar: {
    width: 60,
    textAlign: 'center',
  },
  points: {
    width: 52,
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
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 8,
    paddingHorizontal: 6,
  },
});
