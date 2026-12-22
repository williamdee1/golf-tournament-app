import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import Text from '../components/Text';
import { AppNavigation } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { loadTournament, saveHome, savedHome, useAutoRefresh } from '../services/tournamentStore';
import { showAlert } from '../utils/notify';
import { plural } from '../utils/courses';
import { Button, Dialog, ErrorBox, ErrorText, Field, HeaderButton, Icon, LinkButton, SectionHeader } from '../components/ui';
import SaveStatusBanner from '../components/SaveStatusBanner';
import ProfileDialog from '../components/ProfileDialog';
import LinkAccountDialog from '../components/LinkAccountDialog';
import { colors, fonts, radius } from '../theme';

type Props = {
  navigation: AppNavigation;
  user: any;
  sessionToken: string;
  onLogout: () => void;
  onSwitchAccount: (user: any, sessionToken: string) => void;
};

type TournamentRow = {
  id: string;
  name: string;
  status: string;
  coursesCount: number;
  playersCount: number;
  leader: { names: string; value: string; isMe: boolean } | null;
  me: { position: string; value: string } | null;
};
type OpenRound = { tournamentId: string; tournamentName: string; scorecardId: string; courseName: string; players: string[]; holesPlayed: number; holesTotal: number };
type DeletedRow = { id: string; name: string; daysLeft: number };
type HomeData = { tournaments: TournamentRow[]; openRounds: OpenRound[]; deleted: DeletedRow[] };

export default function HomeScreen({ navigation, user, sessionToken, onLogout, onSwitchAccount }: Props) {
  // The last list this device loaded shows straight away, and when there's no signal
  const [data, setData] = useState<HomeData | null>(savedHome);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState<'join' | 'profile' | 'link' | 'deleted' | null>(null);
  const [code, setCode] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [joinError, setJoinError] = useState('');
  const preloaded = useRef(false);

  const load = useCallback(async () => {
    const result = await api(API_ENDPOINTS.myTournaments, sessionToken);
    // The login has expired (or was signed out elsewhere), so go back to the sign-in screen
    if (result.status === 401) return onLogout();
    if (!result.ok) return setError(result.error);
    const { tournaments, openRounds, deleted } = result.data;
    setError('');
    setData({ tournaments, openRounds, deleted });
    saveHome({ tournaments, openRounds, deleted });

    // Keep a copy of what's being played, so it opens on the course with no signal
    if (preloaded.current) return;
    preloaded.current = true;
    const active = tournaments.filter((t: TournamentRow) => t.status !== 'completed').map((t: TournamentRow) => t.id);
    const ids: string[] = [...new Set<string>([...openRounds.map((r: OpenRound) => r.tournamentId), ...active])];
    ids.slice(0, 3).forEach(id => loadTournament(id, sessionToken));
  }, [sessionToken]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load);

  const openTournament = (id: string, name = '') => navigation.navigate('TournamentDetail', { tournamentId: id, tournamentName: name });

  const openDialog = (next: typeof dialog) => {
    setCode('');
    setJoinError('');
    setDialog(next);
  };

  const join = async () => {
    // Codes are upper case; accept them typed any way, with stray spaces
    const typed = code.replace(/\s+/g, '').toUpperCase();
    if (!typed || isBusy) return;
    setIsBusy(true);
    setJoinError('');
    const result = await api(API_ENDPOINTS.joinTournament(typed), sessionToken, 'POST');
    setIsBusy(false);
    // 409: already in it, so just open it
    if (result.ok || result.status === 409) {
      setDialog(null);
      openTournament(typed, result.data.tournament?.name);
    } else {
      setJoinError(result.status === 404 ? `No tournament has the code ${typed}. Check it and try again.` : result.error);
    }
  };

  const restore = async (row: DeletedRow) => {
    setIsBusy(true);
    const result = await api(API_ENDPOINTS.restoreTournament(row.id), sessionToken, 'POST');
    setIsBusy(false);
    if (!result.ok) return showAlert('Could not restore the tournament', result.error);
    setDialog(null);
    load();
  };

  const tournaments = data?.tournaments || [];
  const active = tournaments.filter(t => t.status !== 'completed');
  const finished = tournaments.filter(t => t.status === 'completed');
  // The latest two; any others are under "In play" in their tournament
  const rounds = (data?.openRounds || []).slice(0, 2);
  const deleted = data?.deleted || [];

  const leaderText = ({ leader, status }: TournamentRow) => {
    if (!leader) return status === 'completed' ? 'No finished rounds' : 'No finished rounds yet';
    const joint = / & |, /.test(leader.names);
    if (status === 'completed') return `Won by ${leader.isMe && !joint ? 'you' : leader.names}, ${leader.value}`;
    return leader.isMe && !joint ? `You lead with ${leader.value}` : `${leader.names} ${joint ? 'lead' : 'leads'} with ${leader.value}`;
  };

  const renderList = (list: TournamentRow[]) => (
    <View style={styles.card}>
      {list.map((tournament, index) => (
        <TouchableOpacity
          key={tournament.id}
          style={[styles.row, index === list.length - 1 && { borderBottomWidth: 0 }]}
          onPress={() => openTournament(tournament.id, tournament.name)}
          accessibilityRole="button"
          activeOpacity={0.7}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={2}>{tournament.name}</Text>
            <Text style={styles.meta} numberOfLines={2}>{leaderText(tournament)}</Text>
            <Text style={styles.meta}>{plural(tournament.coursesCount, 'course')}, {plural(tournament.playersCount, 'player')}</Text>
          </View>
          {tournament.me && (
            <View style={styles.position} accessibilityLabel={`Your position ${tournament.me.position}`}>
              <Text style={styles.positionText}>{tournament.me.position}</Text>
              <Text style={styles.positionLabel}>You</Text>
            </View>
          )}
          <Icon name="chevron-right" size={20} color={colors.muted} />
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.header}>
          <Text style={styles.wordmark} accessibilityRole="header">Caddie</Text>
          <HeaderButton icon="user" label={user?.username || 'Profile'} accessibilityLabel="Your profile" onPress={() => openDialog('profile')} />
        </View>

        <View style={styles.body}>
          {!!error && (data
            ? <Text style={styles.offline}>{error} This is the list from the last time it loaded.</Text>
            : <ErrorBox message={error} onRetry={load} />)}
          {!data && !error && <Text style={styles.loading}>Loading...</Text>}

          {rounds.map(round => (
            <View key={round.scorecardId} style={styles.resume}>
              <Text style={styles.resumeLabel}>Your round in play</Text>
              <Text style={styles.resumeCourse}>{round.courseName}</Text>
              <Text style={styles.meta}>{round.tournamentName}, with {round.players.length > 1 ? round.players.filter(name => name !== user?.username).join(', ') : 'just you'}</Text>
              <View style={styles.resumeFoot}>
                <Text style={styles.resumeProgress}>
                  {round.holesPlayed === 0 ? 'Not started' : `${round.holesPlayed} of ${round.holesTotal} holes scored`}
                </Text>
                <Button
                  label={round.holesPlayed === 0 ? 'Start' : 'Resume'}
                  onPress={() => navigation.navigate('GroupScorecard', { tournamentId: round.tournamentId, scorecardId: round.scorecardId })}
                  style={{ minHeight: 44, minWidth: 116 }}
                />
              </View>
            </View>
          ))}

          {active.length > 0 && (
            <View style={styles.section}>
              <SectionHeader title="Tournaments" />
              {renderList(active)}
            </View>
          )}

          {!!data && tournaments.length === 0 && (
            <View style={[styles.card, styles.empty]}>
              <Text style={styles.emptyTitle}>No tournaments yet</Text>
              <Text style={styles.emptyText}>Set one up for your group, or join one with the link or code you've been sent.</Text>
              {/* An empty account may be a new Google/Apple login made instead of linking an old one */}
              <LinkButton label="Played before with a username and password?" onPress={() => openDialog('link')} style={{ marginTop: 6 }} />
            </View>
          )}

          <View style={styles.actions}>
            <Button label="New tournament" onPress={() => navigation.navigate('CreateTournament')} style={{ flex: 1 }} />
            <Button variant="secondary" label="Join with a code" onPress={() => openDialog('join')} style={{ flex: 1 }} />
          </View>

          {finished.length > 0 && (
            <View style={styles.section}>
              <SectionHeader title="Finished" />
              {renderList(finished)}
            </View>
          )}

          {deleted.length > 0 && (
            <LinkButton label={`Recently deleted (${deleted.length})`} onPress={() => openDialog('deleted')} style={{ alignSelf: 'center', marginTop: 18 }} />
          )}
        </View>
      </ScrollView>

      <Dialog
        visible={dialog === 'join'}
        onClose={() => setDialog(null)}
        title="Join a tournament"
        subtitle="Enter the 6-character code from the organiser."
        actions={(
          <>
            <Button variant="secondary" label="Cancel" onPress={() => setDialog(null)} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Joining...' : 'Join'} onPress={join} disabled={!code.trim() || isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        <Field
          style={styles.codeField}
          value={code}
          onChangeText={text => { setCode(text.toUpperCase()); setJoinError(''); }}
          onSubmitEditing={join}
          autoCapitalize="characters"
          autoCorrect={false}
          autoFocus
          maxLength={8}
          accessibilityLabel="Tournament code"
        />
        <ErrorText>{joinError}</ErrorText>
      </Dialog>

      <Dialog
        visible={dialog === 'deleted'}
        onClose={() => setDialog(null)}
        title="Recently deleted"
        subtitle="Restoring brings back the players, courses and scores."
        actions={<Button variant="secondary" label="Close" onPress={() => setDialog(null)} style={{ flex: 1 }} />}
      >
        {deleted.map(row => (
          <View key={row.id} style={styles.deletedRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{row.name}</Text>
              <Text style={styles.meta}>Gone for good in {plural(row.daysLeft, 'day')}</Text>
            </View>
            <LinkButton label="Restore" onPress={() => restore(row)} disabled={isBusy} />
          </View>
        ))}
      </Dialog>

      {dialog === 'profile' && (
        <ProfileDialog
          user={user}
          sessionToken={sessionToken}
          onSaved={saved => { setDialog(null); onSwitchAccount(saved, sessionToken); }}
          onStats={() => { setDialog(null); navigation.navigate('PlayerStats', { playerId: user.id }); }}
          onLinkAccount={() => openDialog('link')}
          onLogout={onLogout}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'link' && (
        <LinkAccountDialog
          user={user}
          sessionToken={sessionToken}
          onLinked={(linked, token) => { setDialog(null); setData(null); preloaded.current = false; onSwitchAccount(linked, token); }}
          onClose={() => setDialog(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    backgroundColor: colors.green,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  wordmark: {
    fontFamily: fonts.title,
    color: colors.onGreen,
    fontSize: 30,
    lineHeight: 40,
  },
  body: {
    paddingHorizontal: 12,
  },
  loading: {
    marginTop: 24,
    fontSize: 15,
    color: colors.muted,
  },
  offline: {
    marginTop: 14,
    fontSize: 14,
    lineHeight: 20,
    color: colors.danger,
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
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  name: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '600',
    color: colors.ink,
  },
  meta: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  position: {
    alignItems: 'flex-end',
    minWidth: 36,
  },
  positionText: {
    fontSize: 22,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.green,
  },
  positionLabel: {
    fontSize: 13,
    color: colors.muted,
  },
  resume: {
    marginTop: 14,
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.brass,
  },
  resumeLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
  },
  resumeCourse: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 4,
  },
  resumeFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 12,
  },
  resumeProgress: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  empty: {
    marginTop: 16,
    padding: 18,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  emptyText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  codeField: {
    marginTop: 16,
    minHeight: 56,
    fontSize: 24,
    fontWeight: '600',
    letterSpacing: 4,
    textAlign: 'center',
  },
  deletedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 60,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
});
