import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, ErrorBox, SectionHeader } from '../components/ui';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { api } from '../services/api';
import { formatToPar } from '../utils/scoring';
import { plural } from '../utils/courses';
import { colors, fonts, radius } from '../theme';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type HoleRecord = { courseName: string; number: number; par: number; plays: number; average: number };
type RoundRecord = { tournamentId: string; tournamentName: string; courseName: string; holes: number; gross: number; toPar: number; points: number };

const signed = (value: number, digits: number) => (value === 0 ? 'E' : `${value > 0 ? '+' : '-'}${Math.abs(value).toFixed(digits)}`);

// A player's record over every tournament you share with them (or all of your own)
export default function PlayerStats({ navigation, route, user, sessionToken }: Props) {
  const playerId = route.params.playerId || user?.id;
  const isMe = playerId === user?.id;
  const [stats, setStats] = useState<any>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const result = await api(API_ENDPOINTS.playerStats(playerId), sessionToken);
    if (result.ok) setStats(result.data);
    else setError(result.error);
  }, [playerId, sessionToken]);

  useEffect(() => { load(); }, [load]);

  const renderHoles = (title: string, holes: HoleRecord[]) => holes.length > 0 && (
    <View style={styles.section}>
      <SectionHeader title={title} />
      <View style={styles.card}>
        {holes.map((hole, i) => (
          <View key={`${hole.courseName}-${hole.number}`} style={[styles.row, i < holes.length - 1 && styles.divider]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>Hole {hole.number} · Par {hole.par}</Text>
              <Text style={styles.meta} numberOfLines={1}>{hole.courseName} · played {hole.plays === 1 ? 'once' : `${hole.plays} times`}</Text>
            </View>
            <Text style={styles.value}>{signed(hole.average, hole.plays === 1 ? 0 : 1)}</Text>
          </View>
        ))}
      </View>
    </View>
  );

  const facts: [string, string][] = !stats ? [] : [
    ['Rounds finished', String(stats.roundsPlayed)],
    ['Tournaments', `${stats.tournaments}${stats.wins > 0 ? ` (${plural(stats.wins, 'win')})` : ''}`],
    ['Average score', stats.averages.gross === null ? '–' : `${stats.averages.gross.toFixed(1)} (${signed(stats.averages.toPar, 1)})`],
    ['Average Stableford', stats.averages.points === null ? '–' : `${stats.averages.points.toFixed(1)} points`],
    ['Birdies', String(stats.birdies)],
    ...(stats.eagles > 0 ? [['Eagles or better', String(stats.eagles)] as [string, string]] : []),
  ];
  const bests: [string, RoundRecord, string][] = !stats?.bestGross ? [] : [
    ['Lowest score', stats.bestGross, `${stats.bestGross.gross} (${formatToPar(stats.bestGross.toPar)})`],
    ['Most points', stats.bestPoints, String(stats.bestPoints.points)],
  ];

  return (
    <View style={styles.container}>
      <ClubHeader
        onBack={() => navigation.goBack()}
        eyebrow="Player stats"
        title={isMe ? user?.username || 'Your stats' : stats?.player.username || route.params.playerName || 'Player stats'}
        meta={isMe ? undefined : 'From the tournaments you share'}
      />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {!!error && <ErrorBox message={error} onRetry={load} />}
        {!stats && !error && <Text style={styles.note}>Loading...</Text>}
        {!!stats && (
          <>
            <View style={styles.card}>
              {facts.map(([label, value], i) => (
                <View key={label} style={[styles.factRow, i < facts.length - 1 && styles.divider]}>
                  <Text style={styles.factLabel}>{label}</Text>
                  <Text style={styles.factValue}>{value}</Text>
                </View>
              ))}
            </View>
            {stats.onlyFullRounds && <Text style={styles.note}>Averages and best rounds are from 18-hole rounds.</Text>}
            {stats.roundsPlayed === 0 && <Text style={styles.note}>More appears here once a round has a score on every hole.</Text>}

            {bests.length > 0 && (
              <View style={styles.section}>
                <SectionHeader title="Best rounds" />
                <View style={styles.card}>
                  {bests.map(([label, round, value], i) => (
                    <View key={label} style={[styles.row, i < bests.length - 1 && styles.divider]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name}>{label}</Text>
                        <Text style={styles.meta} numberOfLines={2}>{round.courseName} · {round.tournamentName}</Text>
                      </View>
                      <Text style={styles.value}>{value}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {stats.byPar.some((entry: any) => entry.holes > 0) && (
              <View style={styles.section}>
                <SectionHeader title="Scoring by par" />
                <View style={styles.tiles}>
                  {stats.byPar.map((entry: any) => (
                    <View key={entry.par} style={styles.tile}>
                      <Text style={styles.tileLabel}>PAR {entry.par}S</Text>
                      <Text style={styles.tileValue}>{entry.average === null ? '-' : entry.average.toFixed(2)}</Text>
                      <Text style={styles.meta}>{plural(entry.holes, 'hole')}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {renderHoles('Hardest holes', stats.hardest)}
            {renderHoles('Easiest holes', stats.easiest)}
            {stats.hardest.length > 0 && <Text style={styles.note}>Average score against par on each hole.</Text>}

            {stats.rounds.length > 0 && (
              <View style={styles.section}>
                <SectionHeader title="Rounds" />
                <View style={styles.card}>
                  {stats.rounds.map((round: RoundRecord, i: number) => (
                    <TouchableOpacity
                      key={i}
                      style={[styles.row, i < stats.rounds.length - 1 && styles.divider]}
                      onPress={() => navigation.navigate('TournamentDetail', { tournamentId: round.tournamentId, tournamentName: round.tournamentName })}
                      accessibilityRole="button"
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}>{round.courseName}</Text>
                        <Text style={styles.meta} numberOfLines={1}>{round.tournamentName}{round.holes < 18 ? ` · ${round.holes} holes` : ''}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.value}>{round.gross} ({formatToPar(round.toPar)})</Text>
                        <Text style={styles.meta}>{plural(round.points, 'point')}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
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
  section: {
    marginTop: 26,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: 18,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 50,
  },
  factLabel: {
    fontSize: 15,
    color: colors.muted,
  },
  factValue: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 10,
  },
  name: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  meta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  value: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  tiles: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  tileValue: {
    fontFamily: fonts.display,
    fontSize: 30,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 34,
  },
  tileLabel: {
    fontSize: 10,
    letterSpacing: 1.8,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 2,
  },
  note: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 8,
    paddingHorizontal: 6,
  },
});
