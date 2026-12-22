import React from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import RefreshNote from '../components/RefreshNote';
import { ClubHeader, ErrorBox } from '../components/ui';
import { colors, radius } from '../theme';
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
      <ClubHeader onBack={() => navigation.goBack()} title={course?.name || 'Round leaderboard'} meta={tournament ? `Round leaderboard, ${tournament.name}` : undefined} />
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>
        {!course && (tournament || !isLoading) && (
          <ErrorBox message={tournament ? 'This course has been removed from the tournament.' : error?.message || 'Could not load the leaderboard.'} onRetry={tournament ? undefined : refresh} />
        )}
        {!course && isLoading && <Text style={styles.note}>Loading...</Text>}
        {!!course && (
          <>
            <View style={styles.card}>
              <View style={[styles.row, styles.headRow]}>
                <Text style={[styles.headText, styles.position]}>Pos</Text>
                <Text style={[styles.headText, { flex: 1 }]}>Player</Text>
                <Text style={[styles.headText, styles.number]}>To par</Text>
                <Text style={[styles.headText, styles.number]}>Thru</Text>
                <Text style={[styles.headText, styles.number]}>{isNet ? 'Net' : 'Points'}</Text>
              </View>
              {started.map(entry => (
                <TouchableOpacity
                  key={entry.id}
                  style={[styles.row, entry.id === user?.id && styles.mine]}
                  onPress={() => navigation.navigate('CourseScorecard', { tournamentId, courseId: course.id, viewingPlayer: { id: entry.id, username: entry.name } })}
                  accessibilityRole="button"
                  activeOpacity={0.7}
                >
                  <Text style={[styles.text, styles.position]}>{positionOf(entry)}</Text>
                  <Text style={[styles.name, { flex: 1 }]} numberOfLines={2}>{entry.name}</Text>
                  <Text style={[styles.text, styles.number]}>{formatToPar(entry.round.toPar)}</Text>
                  <Text style={[styles.text, styles.number, styles.muted]}>{entry.round.complete ? 'F' : entry.round.holesPlayed}</Text>
                  <Text style={[styles.result, styles.number]}>{isNet ? formatToPar(entry.round.netToPar) : entry.round.points}</Text>
                </TouchableOpacity>
              ))}
              {waiting.map(entry => (
                <View key={entry.id} style={styles.row}>
                  <Text style={[styles.text, styles.position, styles.muted]}>–</Text>
                  <Text style={[styles.name, styles.muted, { flex: 1, fontWeight: '400' }]} numberOfLines={2}>{entry.name}</Text>
                  <Text style={[styles.text, styles.muted]}>Not started</Text>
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
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 0,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 52,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headRow: {
    minHeight: 38,
    backgroundColor: colors.surfaceSunk,
  },
  mine: {
    backgroundColor: colors.greenSoft,
  },
  headText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  position: {
    width: 34,
  },
  number: {
    width: 50,
    textAlign: 'right',
  },
  text: {
    fontSize: 15,
    color: colors.ink,
  },
  name: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.ink,
  },
  result: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  muted: {
    color: colors.muted,
  },
  note: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 10,
  },
});
