import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, HeaderButton, SectionHeader, Button, Icon, Dialog, ErrorBox, ErrorText, Field } from '../components/ui';
import { colors, radius } from '../theme';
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
          large
          onBack={() => navigation.goBack()}
          title={data?.seriesName || route.params.seriesName || 'Competition'}
          meta={data ? `${plural(data.totals.seasons, 'season')}, ${plural(data.totals.rounds, 'round')}, ${plural(data.totals.birdies, 'birdie')}, ${plural(data.totals.eagles, 'eagle')}` : undefined}
          right={data?.canRename ? <HeaderButton icon="edit-2" label="Rename" onPress={() => { setRenameError(''); setNameDraft(data.seriesName); }} /> : undefined}
        />

        <View style={styles.body}>
          {!data && !error && <Text style={styles.note}>Loading...</Text>}
          {!!error && <ErrorBox message={error} onRetry={load} />}

          {data && (
            <>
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
                        <Text style={styles.seasonName}>{season.name}</Text>
                        <Text style={styles.seasonLeader}>
                          {season.leader ? `${season.status === 'completed' ? 'Won by' : 'Led by'} ${season.leader.username}, ${season.leader.value}` : 'No finished rounds yet'}
                        </Text>
                        <Text style={styles.meta}>{plural(season.courses, 'course')}, {plural(season.players, 'player')}. {season.format}.</Text>
                      </View>
                      <Icon name="chevron-right" size={20} color={colors.muted} />
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.section}>
                <SectionHeader title="All-time" />
                <View style={styles.card}>
                  <View style={[styles.statRow, styles.headRow]}>
                    <Text style={[styles.headText, { flex: 1 }]}>Player</Text>
                    <Text style={[styles.headText, styles.number]}>Rounds</Text>
                    <Text style={[styles.headText, styles.number]}>Birdies</Text>
                    <Text style={[styles.headText, styles.number]}>Wins</Text>
                    <Text style={[styles.headText, styles.number]}>Avg pts</Text>
                  </View>
                  {data.players.map((player, index) => (
                    <TouchableOpacity
                      key={player.id}
                      style={[styles.statRow, index < data.players.length - 1 && styles.divider, player.id === user?.id && styles.mine]}
                      onPress={() => navigation.navigate('PlayerStats', { playerId: player.id, playerName: player.username })}
                      accessibilityRole="button"
                      accessibilityLabel={`${player.username}, stats`}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.playerName} numberOfLines={2}>{player.username}</Text>
                        <Text style={styles.meta}>{player.bestRound !== null ? `Best round ${player.bestRound}` : plural(player.seasons, 'season')}</Text>
                      </View>
                      <Text style={[styles.value, styles.number]}>{player.rounds}</Text>
                      <Text style={[styles.value, styles.number]}>{player.birdies}{player.eagles > 0 ? '*' : ''}</Text>
                      <Text style={[styles.value, styles.number]}>{player.wins || '–'}</Text>
                      <Text style={[styles.average, styles.number]}>{player.avgPoints === null ? '–' : player.avgPoints.toFixed(1)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.note}>
                  Avg pts is the average Stableford score per finished round, whatever each season's scoring. Best round is in Stableford points. Birdies count every hole played, and * is an eagle or better. Wins are from finished seasons, joint wins included. Tap a player for their stats.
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
    paddingHorizontal: 12,
  },
  section: {
    marginTop: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  seasonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 10,
  },
  seasonName: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  seasonLeader: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.ink,
  },
  meta: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 54,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  headRow: {
    minHeight: 40,
    backgroundColor: colors.surfaceSunk,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  mine: {
    backgroundColor: colors.greenSoft,
  },
  headText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  number: {
    width: 52,
    textAlign: 'right',
  },
  playerName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.ink,
  },
  value: {
    fontSize: 15,
    color: colors.ink,
  },
  average: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.ink,
  },
  note: {
    fontSize: 13,
    lineHeight: 19,
    color: colors.muted,
    marginTop: 10,
  },
});
