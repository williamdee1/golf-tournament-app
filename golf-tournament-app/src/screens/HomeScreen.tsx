import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import Text from '../components/Text';
import { AppNavigation } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { loadTournament, saveHome, savedHome, useAutoRefresh } from '../services/tournamentStore';
import { showAlert } from '../utils/notify';
import { plural } from '../utils/courses';
import { Button, Dialog, ErrorBox, ErrorText, Field, Icon, LinkButton, SectionHeader } from '../components/ui';
import SaveStatusBanner from '../components/SaveStatusBanner';
import ProfileDialog from '../components/ProfileDialog';
import LinkAccountDialog from '../components/LinkAccountDialog';
import { colors, fonts, radius, stripes } from '../theme';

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
          style={[styles.row, index < list.length - 1 && styles.rowDivider]}
          onPress={() => openTournament(tournament.id, tournament.name)}
          accessibilityRole="button"
          activeOpacity={0.7}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={2}>{tournament.name}</Text>
            <Text style={styles.meta} numberOfLines={2}>{leaderText(tournament)}</Text>
            <Text style={styles.meta}>{plural(tournament.coursesCount, 'course')} · {plural(tournament.playersCount, 'player')}</Text>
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
        <View style={[styles.header, stripes]}>
          <View style={styles.headerTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.wordmark} accessibilityRole="header">Caddie</Text>
              <Text style={styles.welcome}>Welcome back, {user?.username}</Text>
            </View>
            <TouchableOpacity style={styles.avatarButton} onPress={() => openDialog('profile')} accessibilityRole="button" accessibilityLabel="Your profile" activeOpacity={0.8}>
              <Text style={styles.avatarText}>{(user?.username || '?').charAt(0).toUpperCase()}</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity style={styles.headerPrimary} onPress={() => navigation.navigate('CreateTournament')} accessibilityRole="button" activeOpacity={0.85}>
              <Icon name="plus" size={17} color={colors.green} />
              <Text style={styles.headerPrimaryText}>New tournament</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerSecondary} onPress={() => openDialog('join')} accessibilityRole="button" activeOpacity={0.85}>
              <Text style={styles.headerSecondaryText}>Join with a code</Text>
            </TouchableOpacity>
          </View>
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
              <Text style={styles.meta}>{round.tournamentName} · with {round.players.length > 1 ? round.players.filter(name => name !== user?.username).join(', ') : 'just you'}</Text>
              <View style={styles.resumeFoot}>
                <Text style={styles.resumeProgress}>
                  {round.holesPlayed === 0 ? 'Not started' : `${round.holesPlayed} of ${round.holesTotal} holes scored`}
                </Text>
                <Button
                  label={round.holesPlayed === 0 ? 'Start' : 'Resume'}
                  onPress={() => navigation.navigate('GroupScorecard', { tournamentId: round.tournamentId, scorecardId: round.scorecardId })}
                  style={{ minHeight: 44 }}
                />
              </View>
            </View>
          ))}

          {active.length > 0 && (
            <View style={styles.section}>
              <SectionHeader title="My tournaments" />
              {renderList(active)}
            </View>
          )}

          {!!data && tournaments.length === 0 && (
            <>
              {/* An empty account may be a new Google/Apple login made instead of linking an old one */}
              <TouchableOpacity style={styles.linkPrompt} onPress={() => openDialog('link')} accessibilityRole="button" activeOpacity={0.8}>
                <Text style={styles.linkPromptTitle}>Played before with a username and password?</Text>
                <Text style={styles.linkPromptAction}>Link your old account ›</Text>
              </TouchableOpacity>
              <View style={styles.section}>
                <SectionHeader title="My tournaments" />
                <View style={[styles.card, styles.emptyState]}>
                  <Text style={styles.emptyText}>No tournaments yet</Text>
                  <Text style={styles.emptySubtext}>Start one for your group, or join with a code</Text>
                </View>
              </View>
            </>
          )}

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
        subtitle="Enter the 6-character code the organiser shared"
        actions={(
          <>
            <Button variant="secondary" label="Cancel" onPress={() => setDialog(null)} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Joining...' : 'Join'} onPress={join} disabled={!code.trim() || isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        <Field
          style={styles.codeField}
          placeholder="ABC123"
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
    backgroundColor: colors.green,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 24,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  wordmark: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 40,
    fontWeight: '600',
    lineHeight: 44,
  },
  welcome: {
    color: colors.creamMuted,
    fontSize: 14,
    marginTop: 2,
  },
  avatarButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    borderColor: colors.brassLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 24,
    fontWeight: '600',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  headerPrimary: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.cream,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  headerPrimaryText: {
    color: colors.green,
    fontSize: 15,
    fontWeight: '600',
  },
  headerSecondary: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.creamBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSecondaryText: {
    color: colors.cream,
    fontSize: 15,
    fontWeight: '600',
  },
  body: {
    paddingHorizontal: 16,
  },
  section: {
    marginTop: 26,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingLeft: 18,
    paddingRight: 8,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 76,
    paddingVertical: 12,
  },
  name: {
    flexShrink: 1,
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 28,
  },
  meta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 3,
  },
  position: {
    alignItems: 'flex-end',
  },
  positionText: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '600',
    color: colors.green,
  },
  positionLabel: {
    fontSize: 11,
    color: colors.muted,
  },
  resume: {
    marginTop: 18,
    paddingVertical: 16,
    paddingHorizontal: 18,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
  resumeLabel: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.brass,
    marginBottom: 4,
  },
  resumeCourse: {
    fontFamily: fonts.display,
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '600',
    color: colors.ink,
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
    fontSize: 13,
    color: colors.muted,
  },
  loading: {
    marginTop: 26,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  offline: {
    marginTop: 18,
    fontSize: 13,
    lineHeight: 18,
    color: colors.danger,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingRight: 18,
    gap: 4,
  },
  emptyText: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
  },
  emptySubtext: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  linkPrompt: {
    marginTop: 18,
    padding: 18,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brassLight,
  },
  linkPromptTitle: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.ink,
  },
  linkPromptAction: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
    marginTop: 6,
  },
  codeField: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    minHeight: 56,
    marginTop: 16,
    fontFamily: fonts.display,
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: 6,
    textAlign: 'center',
    color: colors.ink,
    backgroundColor: colors.ground,
    marginBottom: 12,
  },
  deletedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
});
