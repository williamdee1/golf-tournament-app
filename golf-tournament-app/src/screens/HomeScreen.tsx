import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, TextInput, Modal } from 'react-native';
import Text from '../components/Text';
import { AppNavigation } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { showAlert, confirmAction } from '../utils/notify';
import { Button, Icon, SectionHeader } from '../components/ui';
import { colors, fonts, radius, stripes } from '../theme';

type Props = {
  navigation: AppNavigation;
  user: any;
  sessionToken: string;
  onLogout: () => void;
  onSwitchAccount: (user: any, sessionToken: string) => void;
};

type Tournament = {
  id: string;
  name: string;
  coursesCount: number;
  playersCount: number;
  createdAt: string;
  status: string;
  createdBy?: string;
};

export default function HomeScreen({ navigation, user, sessionToken, onLogout, onSwitchAccount }: Props) {
  const [createdTournaments, setCreatedTournaments] = useState<Tournament[]>([]);
  const [joinedTournaments, setJoinedTournaments] = useState<Tournament[]>([]);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [tournamentId, setTournamentId] = useState('');
  // Starts true so the empty-account prompt doesn't flash before the first load
  const [isLoadingTournaments, setIsLoadingTournaments] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkUsername, setLinkUsername] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [showProfile, setShowProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileIndex, setProfileIndex] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{ ok: boolean; text: string } | null>(null);
  // Whether this account signs in with Google/Apple (only then can an old account be linked to it)
  const [canLinkOldAccount, setCanLinkOldAccount] = useState(false);

  useEffect(() => {
    if (user && sessionToken) {
      loadTournaments();
    }
  }, [user, sessionToken]);

  const loadTournaments = async () => {
    setIsLoadingTournaments(true);
    setLoadError('');
    try {
      const [createdResponse, joinedResponse] = await Promise.all([
        fetch(API_ENDPOINTS.createdTournaments, { headers: { 'Authorization': `Bearer ${sessionToken}` } }),
        fetch(API_ENDPOINTS.joinedTournaments, { headers: { 'Authorization': `Bearer ${sessionToken}` } }),
      ]);
      // The login has expired (or was signed out elsewhere), so go back to the sign-in screen
      if (createdResponse.status === 401 || joinedResponse.status === 401) {
        onLogout();
        return;
      }
      const createdData = await createdResponse.json();
      const joinedData = await joinedResponse.json();
      if (createdData.success && joinedData.success) {
        setCreatedTournaments(createdData.tournaments);
        setJoinedTournaments(joinedData.tournaments);
      } else {
        setLoadError(createdData.error || joinedData.error || 'Could not load your tournaments.');
      }
    } catch (error) {
      console.error('Error loading tournaments:', error);
      setLoadError('Could not reach the server. Check your connection and try again.');
    } finally {
      setIsLoadingTournaments(false);
    }
  };

  const closeJoinModal = () => {
    setShowJoinModal(false);
    setTournamentId('');
    setJoinError('');
  };

  const joinTournament = async () => {
    // Codes are upper case; accept them typed any way, with stray spaces
    const code = tournamentId.replace(/\s+/g, '').toUpperCase();
    if (!code) return;
    setIsJoining(true);
    setJoinError('');
    try {
      const response = await fetch(API_ENDPOINTS.joinTournament(code), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
      });
      const data = await response.json();
      if (data.success) {
        closeJoinModal();
        openTournament({ id: data.tournament.id, name: data.tournament.name } as Tournament);
      } else if (response.status === 409) {
        // Already in it: just open it
        closeJoinModal();
        openTournament({ id: code, name: '' } as Tournament);
      } else if (response.status === 404) {
        setJoinError(`No tournament has the code ${code}. Check it and try again.`);
      } else {
        setJoinError(data.error || 'Could not join the tournament. Please try again.');
      }
    } catch (error) {
      console.error('Join tournament error:', error);
      setJoinError('No connection. Please try again.');
    } finally {
      setIsJoining(false);
    }
  };

  const openProfile = async () => {
    setProfileName(user?.username || '');
    setProfileIndex(user?.handicapIndex === null || user?.handicapIndex === undefined ? '' : String(user.handicapIndex));
    setProfileMessage(null);
    setShowProfile(true);
    try {
      const response = await fetch(API_ENDPOINTS.me, { headers: { 'Authorization': `Bearer ${sessionToken}` } });
      const data = await response.json();
      if (data.success) {
        // The server's copy is the latest (e.g. changed on another device)
        setProfileName(data.user.username || '');
        setProfileIndex(data.user.handicapIndex === null || data.user.handicapIndex === undefined ? '' : String(data.user.handicapIndex));
        setCanLinkOldAccount((data.user.linkedProviders || []).length > 0);
      }
    } catch (error) {
      console.error('Error loading profile:', error);
    }
  };

  // Display name and handicap index. The index is the starting course handicap for new rounds.
  const saveProfile = async () => {
    const index = profileIndex.trim().replace(',', '.');
    setIsSavingProfile(true);
    setProfileMessage(null);
    try {
      const response = await fetch(API_ENDPOINTS.me, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: profileName, handicapIndex: index === '' ? null : index }),
      });
      const data = await response.json();
      if (data.success) {
        setProfileMessage({ ok: true, text: 'Saved' });
        onSwitchAccount(data.user, sessionToken);
      } else {
        setProfileMessage({ ok: false, text: data.error || 'Could not save. Please try again.' });
      }
    } catch (error) {
      setProfileMessage({ ok: false, text: 'No connection. Please try again.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const closeLinkModal = () => {
    setShowLinkModal(false);
    setLinkUsername('');
    setLinkPassword('');
    setLinkError('');
  };

  // Moves this Google/Apple sign-in onto an old username/password account and switches to it
  const linkExistingAccount = async () => {
    setIsLinking(true);
    setLinkError('');
    try {
      const response = await fetch(API_ENDPOINTS.linkExistingAccount, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: linkUsername.trim(), password: linkPassword }),
      });
      const data = await response.json();
      if (data.success) {
        closeLinkModal();
        onSwitchAccount(data.user, data.sessionToken);
      } else {
        setLinkError(data.error || 'Failed to link account');
      }
    } catch (error) {
      setLinkError('Failed to connect to server. Please try again.');
    } finally {
      setIsLinking(false);
    }
  };

  const openTournament = (tournament: Tournament) => {
    navigation.navigate('TournamentDetail', {
      tournamentId: tournament.id,
      tournamentName: tournament.name,
      isExisting: true,
    });
  };

  const deleteTournament = (tournament: Tournament) => {
    confirmAction(`Delete "${tournament.name}" and all its scores? This can't be undone.`, async () => {
      try {
        const response = await fetch(API_ENDPOINTS.deleteTournament(tournament.id), {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${sessionToken}` },
        });
        const data = await response.json();
        if (data.success) {
          loadTournaments();
        } else {
          showAlert('Could not delete the tournament', data.error || 'Please try again.');
        }
      } catch (error) {
        showAlert('Could not delete the tournament', 'Failed to connect to server. Please try again.');
      }
    }, 'Delete');
  };

  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const renderTournaments = (list: Tournament[], canDelete: boolean) => (
    <View style={styles.card}>
      {list.map((tournament, index) => (
        <View key={tournament.id} style={[styles.tournamentRow, index < list.length - 1 && styles.rowDivider]}>
          <TouchableOpacity style={styles.tournamentMain} onPress={() => openTournament(tournament)} activeOpacity={0.7}>
            <View style={styles.tournamentTitleRow}>
              <Text style={styles.tournamentName} numberOfLines={1}>{tournament.name}</Text>
              {tournament.status === 'completed' && <Text style={styles.statusDone}>COMPLETED</Text>}
            </View>
            <Text style={styles.tournamentMeta}>
              {plural(tournament.coursesCount, 'course')} · {plural(tournament.playersCount, 'player')} · Code {tournament.id}
            </Text>
          </TouchableOpacity>
          {canDelete ? (
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => deleteTournament(tournament)}
              accessibilityLabel={`Delete ${tournament.name}`}
            >
              <Icon name="trash-2" size={17} color={colors.muted} />
            </TouchableOpacity>
          ) : (
            <Icon name="chevron-right" size={20} color={colors.muted} style={{ marginRight: 4 }} />
          )}
        </View>
      ))}
    </View>
  );

  const initial = (user?.username || '?').charAt(0).toUpperCase();

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View style={[styles.header, stripes]}>
        <View style={styles.headerTop}>
          <View>
            <Text style={styles.wordmark}>Caddie</Text>
            <Text style={styles.welcome}>Welcome back, {user?.username}</Text>
          </View>
          <TouchableOpacity style={styles.avatarButton} onPress={openProfile} accessibilityLabel="Your profile" activeOpacity={0.8}>
            <Text style={styles.avatarText}>{initial}</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.headerPrimary} onPress={() => navigation.navigate('CreateTournament')} activeOpacity={0.85}>
            <Icon name="plus" size={17} color={colors.green} />
            <Text style={styles.headerPrimaryText}>New tournament</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.headerSecondary} onPress={() => setShowJoinModal(true)} activeOpacity={0.85}>
            <Text style={styles.headerSecondaryText}>Join with a code</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.body}>
        {!!loadError && (
          <View style={styles.loadErrorBox}>
            <Text style={styles.loadErrorText}>{loadError}</Text>
            <Button label="Try again" onPress={loadTournaments} style={{ alignSelf: 'flex-start' }} />
          </View>
        )}

        {/* Shown on an empty account, e.g. a new Google/Apple login made instead of linking an old account */}
        {!isLoadingTournaments && !loadError && createdTournaments.length === 0 && joinedTournaments.length === 0 && (
          <TouchableOpacity style={styles.linkPrompt} onPress={() => setShowLinkModal(true)} activeOpacity={0.8}>
            <Text style={styles.linkPromptTitle}>Played before with a username and password?</Text>
            <Text style={styles.linkPromptAction}>Link your old account ›</Text>
          </TouchableOpacity>
        )}

        <View style={styles.section}>
          <SectionHeader title="MY TOURNAMENTS" />
          {isLoadingTournaments ? (
            <View style={[styles.card, styles.emptyState]}>
              <Text style={styles.emptySubtext}>Loading...</Text>
            </View>
          ) : loadError ? null : createdTournaments.length === 0 ? (
            <View style={[styles.card, styles.emptyState]}>
              <Text style={styles.emptyText}>No tournaments yet</Text>
              <Text style={styles.emptySubtext}>Start one for your group, or join with a code</Text>
            </View>
          ) : (
            renderTournaments(createdTournaments, true)
          )}
        </View>

        {joinedTournaments.length > 0 && (
          <View style={styles.section}>
            <SectionHeader title="JOINED" />
            {renderTournaments(joinedTournaments, false)}
          </View>
        )}
      </View>

      {/* Join Modal */}
      <Modal visible={showJoinModal} animationType="slide" transparent onRequestClose={closeJoinModal}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Join a tournament</Text>
            <Text style={styles.modalSubtitle}>Enter the 6-character code the organiser shared</Text>
            <TextInput
              style={styles.codeInput}
              placeholder="ABC123"
              placeholderTextColor={colors.placeholder}
              value={tournamentId}
              onChangeText={text => { setTournamentId(text.toUpperCase()); setJoinError(''); }}
              onSubmitEditing={joinTournament}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={8}
            />
            {!!joinError && <Text style={styles.errorText}>{joinError}</Text>}
            <View style={styles.modalActions}>
              <Button variant="secondary" label="Cancel" onPress={closeJoinModal} style={{ flex: 1 }} />
              <Button
                label={isJoining ? 'Joining...' : 'Join'}
                onPress={joinTournament}
                disabled={!tournamentId.trim() || isJoining}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>

      {/* Profile Modal */}
      <Modal visible={showProfile} animationType="slide" transparent onRequestClose={() => setShowProfile(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.profileAvatar}>
              <Text style={styles.profileAvatarText}>{(profileName || initial).charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={[styles.modalTitle, { textAlign: 'center' }]}>Your profile</Text>

            <Text style={styles.fieldLabel}>DISPLAY NAME</Text>
            <TextInput
              style={styles.input}
              value={profileName}
              onChangeText={text => { setProfileName(text); setProfileMessage(null); }}
              placeholder="Your name"
              placeholderTextColor={colors.placeholder}
              maxLength={24}
              autoCorrect={false}
            />
            <Text style={styles.fieldLabel}>HANDICAP INDEX</Text>
            <TextInput
              style={styles.input}
              value={profileIndex}
              onChangeText={text => { setProfileIndex(text); setProfileMessage(null); }}
              placeholder="e.g. 14.2"
              placeholderTextColor={colors.placeholder}
              keyboardType="decimal-pad"
              maxLength={5}
            />
            <Text style={styles.fieldHint}>
              Used as your course handicap whenever you start a round on a course you don't have one for yet. You can still change it on the scorecard.
            </Text>
            {!!profileMessage && (
              <Text style={profileMessage.ok ? styles.okText : styles.errorText}>{profileMessage.text}</Text>
            )}
            <Button
              label={isSavingProfile ? 'Saving...' : 'Save'}
              onPress={saveProfile}
              disabled={isSavingProfile || !profileName.trim()}
              style={{ marginTop: 6 }}
            />

            {canLinkOldAccount && (
              <TouchableOpacity
                style={styles.profileLink}
                onPress={() => { setShowProfile(false); setShowLinkModal(true); }}
                activeOpacity={0.7}
              >
                <Text style={styles.profileLinkText}>Played before with a username and password? Link your old account ›</Text>
              </TouchableOpacity>
            )}

            <View style={styles.profileFooter}>
              <Button variant="secondary" label="Close" onPress={() => setShowProfile(false)} style={{ flex: 1 }} />
              <Button variant="danger" label="Sign out" onPress={() => { setShowProfile(false); onLogout(); }} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Link Old Account Modal */}
      <Modal visible={showLinkModal} animationType="slide" transparent onRequestClose={closeLinkModal}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Link your old account</Text>
            <Text style={styles.modalSubtitle}>
              Enter the username and password you used before. From now on this sign-in opens that account. Any
              tournaments and scores on this new account ({user?.username}) move over to it, and this account is removed.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Username"
              placeholderTextColor={colors.placeholder}
              value={linkUsername}
              onChangeText={setLinkUsername}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <TextInput
              style={styles.input}
              placeholder="Password"
              placeholderTextColor={colors.placeholder}
              value={linkPassword}
              onChangeText={setLinkPassword}
              secureTextEntry
              onSubmitEditing={linkExistingAccount}
            />
            {!!linkError && <Text style={styles.errorText}>{linkError}</Text>}
            <View style={styles.modalActions}>
              <Button variant="secondary" label="Cancel" onPress={closeLinkModal} style={{ flex: 1 }} />
              <Button
                label={isLinking ? 'Linking...' : 'Link'}
                onPress={linkExistingAccount}
                disabled={!linkUsername.trim() || !linkPassword || isLinking}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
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
  tournamentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 76,
  },
  tournamentMain: {
    flex: 1,
    paddingVertical: 12,
  },
  tournamentTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  tournamentName: {
    flexShrink: 1,
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 28,
  },
  statusDone: {
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: '700',
    color: colors.brass,
  },
  tournamentMeta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 3,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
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
  loadErrorBox: {
    marginTop: 18,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    gap: 12,
  },
  loadErrorText: {
    color: colors.danger,
    fontSize: 14,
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

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: colors.surface,
    padding: 24,
    borderRadius: radius.lg,
    width: '90%',
    maxWidth: 420,
  },
  modalTitle: {
    fontFamily: fonts.display,
    fontSize: 30,
    fontWeight: '600',
    color: colors.ink,
    marginBottom: 6,
  },
  modalSubtitle: {
    fontSize: 14,
    color: colors.muted,
    lineHeight: 20,
    marginBottom: 16,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  codeInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    minHeight: 56,
    fontFamily: fonts.display,
    fontSize: 30,
    fontWeight: '600',
    letterSpacing: 6,
    textAlign: 'center',
    color: colors.ink,
    backgroundColor: colors.ground,
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    minHeight: 48,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.ground,
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 6,
    marginTop: 6,
  },
  fieldHint: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginTop: -4,
    marginBottom: 10,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    marginBottom: 10,
  },
  okText: {
    color: colors.green,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 10,
  },
  profileAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 10,
  },
  profileAvatarText: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 32,
    fontWeight: '600',
  },
  profileLink: {
    marginTop: 16,
    minHeight: 44,
    justifyContent: 'center',
  },
  profileLinkText: {
    fontSize: 14,
    color: colors.brass,
    fontWeight: '500',
    textAlign: 'center',
  },
  profileFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
});
