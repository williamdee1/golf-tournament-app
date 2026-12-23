import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, SectionHeader, Button, Icon, Dialog, ErrorBox, ErrorText, Field } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { plural } from '../utils/courses';
import { AppNavigation, AppRoute } from '../navigation/types';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type SeriesData = {
  seriesName: string;
  canRename: boolean;
  seasons: { id: string; name: string; status: string; players: number; courses: number; format: string; leader: { username: string; value: string } | null }[];
  players: { id: string; username: string; seasons: number; rounds: number; avgPoints: number | null; birdies: number; eagles: number; wins: number; bestRound: number | null }[];
  totals: { seasons: number; rounds: number; birdies: number; eagles: number };
};

// A competition across all its seasons (e.g. LIT 2026, LIT 2027): every season, and each player's overall record
export default function SeriesScreen({ navigation, route, user, sessionToken }: Props) {
  const { tournamentId } = route.params;
  const [data, setData] = useState<SeriesData | null>(null);
  const [error, setError] = useState('');
  // Holding the competition's name on the tournament page comes straight here to rename it
  const [nameDraft, setNameDraft] = useState<string | null>(route.params.rename ? route.params.seriesName || '' : null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameError, setRenameError] = useState('');

  const load = useCallback(async () => {
    setError('');
    const result = await api(API_ENDPOINTS.tournamentSeries(tournamentId), sessionToken);
    if (result.ok) setData(result.data);
    else setError(result.error);
  }, [tournamentId, sessionToken]);
  useEffect(() => { load(); }, [load]);

  const rename = async () => {
    setIsRenaming(true);
    setRenameError('');
    const result = await api(API_ENDPOINTS.seriesName(tournamentId), sessionToken, 'PUT', { name: nameDraft });
    setIsRenaming(false);
    if (!result.ok) return setRenameError(result.error);
    setData(prev => (prev ? { ...prev, seriesName: result.data.seriesName } : prev));
    setNameDraft(null);
  };

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <ClubHeader
          onBack={() => navigation.goBack()}
          eyebrow="Competition"
          title={data?.seriesName || route.params.seriesName || 'Competition'}
          meta={data ? `${plural(data.totals.seasons, 'season')} · ${plural(data.players.length, 'player')}` : undefined}
        />

        <View style={styles.body}>
          {!data && !error && <Text style={styles.note}>Loading...</Text>}
          {!!error && <ErrorBox message={error} onRetry={load} />}

          {data && (
            <>
              {data.canRename && (
                <TouchableOpacity style={styles.renameLink} onPress={() => { setRenameError(''); setNameDraft(data.seriesName); }} accessibilityRole="button" accessibilityLabel="Rename the competition">
                  <Icon name="edit-2" size={14} color={colors.brass} />
                  <Text style={styles.renameText}>Rename</Text>
                </TouchableOpacity>
              )}

              <View style={[styles.tiles, !data.canRename && { marginTop: 18 }]}>
                {([['SEASONS', data.totals.seasons], ['ROUNDS', data.totals.rounds], ['BIRDIES', data.totals.birdies], ['EAGLES', data.totals.eagles]] as const).map(([label, value]) => (
                  <View key={label} style={styles.tile}>
                    <Text style={styles.tileValue}>{value}</Text>
                    <Text style={styles.tileLabel}>{label}</Text>
                  </View>
                ))}
              </View>

              <View style={styles.section}>
                <SectionHeader title="Seasons" />
                <View style={styles.card}>
                  {[...data.seasons].reverse().map((season, index, list) => (
                    <TouchableOpacity
                      key={season.id}
                      style={[styles.seasonRow, index < list.length - 1 && styles.divider]}
                      onPress={() => navigation.navigate('TournamentDetail', { tournamentId: season.id, tournamentName: season.name })}
                      accessibilityRole="button"
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <View style={styles.seasonTitleRow}>
                          <Text style={[styles.seasonName, { flexShrink: 1 }]}>{season.name}</Text>
                          {season.status !== 'completed' && <Text style={styles.liveTag}>IN PROGRESS</Text>}
                        </View>
                        <Text style={styles.seasonMeta}>{plural(season.courses, 'course')} · {plural(season.players, 'player')} · {season.format}</Text>
                        {season.leader ? (
                          <Text style={styles.seasonWinner}>
                            {season.status === 'completed' ? 'Winner' : 'Leading'}: <Text style={styles.seasonWinnerName}>{season.leader.username}</Text> · {season.leader.value}
                          </Text>
                        ) : <Text style={styles.seasonMeta}>No finished rounds yet</Text>}
                      </View>
                      <Icon name="chevron-right" size={20} color={colors.muted} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.section}>
                <SectionHeader title="All-time" />
                <View style={styles.card}>
                  <View style={[styles.statRow, styles.statHead]}>
                    <Text style={[styles.headText, { flex: 1 }]}>Player</Text>
                    <Text style={[styles.headText, styles.num]}>Avg pts</Text>
                    <Text style={[styles.headText, styles.num]}>Rounds</Text>
                    <Text style={[styles.headText, styles.num]}>Birdies</Text>
                    <Text style={[styles.headText, styles.numNarrow]}>Wins</Text>
                  </View>
                  {data.players.map((player, index) => (
                    <TouchableOpacity
                      key={player.id}
                      style={[styles.statRow, index < data.players.length - 1 && styles.divider]}
                      onPress={() => navigation.navigate('PlayerStats', { playerId: player.id, playerName: player.username })}
                      accessibilityRole="button"
                      accessibilityLabel={`${player.username}, stats`}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.playerName} numberOfLines={2}>{player.username}</Text>
                        <Text style={styles.playerSub}>{plural(player.seasons, 'season')}{player.bestRound !== null ? ` · best ${player.bestRound}` : ''}</Text>
                      </View>
                      <Text style={[styles.bigNum, styles.num]}>{player.avgPoints === null ? '-' : player.avgPoints.toFixed(1)}</Text>
                      <Text style={[styles.smallNum, styles.num]}>{player.rounds}</Text>
                      <Text style={[styles.smallNum, styles.num]}>{player.birdies}{player.eagles > 0 ? '*' : ''}</Text>
                      <Text style={[styles.smallNum, styles.numNarrow]}>{player.wins || '-'}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.note}>
                  Avg pts is the average Stableford score per finished round, across every season whatever its format; "best" is the highest. Birdies count every hole played; * = an eagle or better. Wins are finished seasons only, joint wins included. Tap a player for their stats.
                </Text>
              </View>
            </>
          )}
        </View>
      </ScrollView>

      <Dialog
        visible={nameDraft !== null}
        onClose={() => setNameDraft(null)}
        title="Rename competition"
        subtitle={'The name for all its seasons together, such as "LIT" for LIT 2026 and LIT 2027.'}
        actions={(
          <>
            <Button variant="secondary" label="Cancel" onPress={() => setNameDraft(null)} style={{ flex: 1 }} />
            <Button label={isRenaming ? 'Saving...' : 'Save'} onPress={rename} disabled={isRenaming || !(nameDraft || '').trim()} style={{ flex: 1 }} />
          </>
        )}
      >
        <Field style={{ marginTop: 16 }} value={nameDraft || ''} onChangeText={setNameDraft} onSubmitEditing={rename} maxLength={60} autoFocus accessibilityLabel="Competition name" />
        <ErrorText>{renameError}</ErrorText>
      </Dialog>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
  },
  body: {
    paddingHorizontal: 16,
  },
  renameLink: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 4,
  },
  renameText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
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
  section: {
    marginTop: 26,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: 16,
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  seasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
  },
  seasonTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  seasonName: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 28,
  },
  liveTag: {
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: '700',
    color: colors.brass,
  },
  seasonMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 3,
  },
  seasonWinner: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
  },
  seasonWinnerName: {
    fontWeight: '600',
    color: colors.ink,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 58,
    gap: 4,
  },
  statHead: {
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
  },
  num: {
    width: 54,
    textAlign: 'center',
  },
  numNarrow: {
    width: 40,
    textAlign: 'center',
  },
  playerName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  playerSub: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  bigNum: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  smallNum: {
    fontFamily: fonts.display,
    fontSize: 19,
    fontWeight: '600',
    color: colors.ink,
  },
  note: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginTop: 8,
    paddingHorizontal: 6,
  },
});
