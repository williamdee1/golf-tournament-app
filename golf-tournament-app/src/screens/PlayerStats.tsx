import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, ErrorBox, SectionHeader } from '../components/ui';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { api } from '../services/api';
import { formatToPar } from '../utils/scoring';
import { plural } from '../utils/courses';
import { colors, radius } from '../theme';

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
        {holes.map(hole => (
          <View key={`${hole.courseName}-${hole.number}`} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>Hole {hole.number}, par {hole.par}</Text>
              <Text style={styles.meta} numberOfLines={1}>{hole.courseName}, played {hole.plays === 1 ? 'once' : `${hole.plays} times`}</Text>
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
        title={isMe ? 'Your stats' : stats?.player.username || route.params.playerName || 'Player stats'}
        meta={isMe ? undefined : 'From the tournaments you share'}
      />
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40 }}>
        {!!error && <ErrorBox message={error} onRetry={load} />}
        {!stats && !error && <Text style={styles.note}>Loading...</Text>}
        {!!stats && (
          <>
            <View style={styles.card}>
              {facts.map(([label, value]) => (
                <View key={label} style={styles.factRow}>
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
                  {bests.map(([label, round, value]) => (
                    <View key={label} style={styles.row}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name}>{label}</Text>
                        <Text style={styles.meta} numberOfLines={2}>{round.courseName}, {round.tournamentName}</Text>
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
                <View style={[styles.card, { flexDirection: 'row' }]}>
                  {stats.byPar.map((entry: any, i: number) => (
                    <View key={entry.par} style={[styles.parCell, i > 0 && styles.parDivider]}>
                      <Text style={styles.meta}>Par {entry.par}s</Text>
                      <Text style={styles.parValue}>{entry.average === null ? '–' : entry.average.toFixed(2)}</Text>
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
                      style={styles.row}
                      onPress={() => navigation.navigate('TournamentDetail', { tournamentId: round.tournamentId, tournamentName: round.tournamentName })}
                      accessibilityRole="button"
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.name} numberOfLines={1}>{round.courseName}</Text>
                        <Text style={styles.meta} numberOfLines={1}>{round.tournamentName}{round.holes < 18 ? `, ${round.holes} holes` : ''}</Text>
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
    marginTop: 24,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  factRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    marginBottom: -1,
  },
  factLabel: {
    fontSize: 15,
    color: colors.muted,
  },
  factValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
    marginBottom: -1,
  },
  name: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.ink,
  },
  meta: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  value: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  parCell: {
    flex: 1,
    padding: 12,
  },
  parDivider: {
    borderLeftWidth: 1,
    borderLeftColor: colors.hairline,
  },
  parValue: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.ink,
    marginVertical: 2,
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 10,
  },
});
