import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, HeaderButton, SectionHeader, Button, Icon, Dialog, Field, ErrorText, ErrorBox, CheckRow, LinkButton } from '../components/ui';
import { colors, radius } from '../theme';
import { AppNavigation, AppRoute } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { setTournament, useTournament } from '../services/tournamentStore';
import { showAlert, confirmAction } from '../utils/notify';
import { playerStandings, formatOf, formatValue, describeFormat, countedText, positionText, isScored, TournamentFormat, PlayerStanding } from '../utils/scoring';
import { plural, teeOf } from '../utils/courses';
import FormatPicker from '../components/FormatPicker';
import SaveStatusBanner from '../components/SaveStatusBanner';
import RefreshNote from '../components/RefreshNote';
import GroupEditor, { GroupDraft } from '../components/GroupEditor';
import AddCourseDialog from '../components/AddCourseDialog';
import EditHolesDialog from '../components/EditHolesDialog';
import ManageTournamentDialog from '../components/ManageTournamentDialog';
import JoinTournament from '../components/JoinTournament';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type OpenDialog = 'format' | 'end' | 'renew' | 'pastPlayers' | 'addCourse' | 'manage' | null;

export default function TournamentDetail({ navigation, route, user, sessionToken = '' }: Props) {
  // justCreated: arriving straight from New tournament, so prompt for courses and sharing
  const { tournamentName: initialName, tournamentId, justCreated } = route.params;
  const { tournament, loadedAt, isLoading, error, refresh } = useTournament(tournamentId, sessionToken);
  // Seasons of this tournament, and the players and courses from its other seasons that can be re-added
  const [series, setSeries] = useState<{ seriesName: string; seasons: any[]; pastPlayers: any[]; pastCourses: any[] } | null>(null);

  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [dialogError, setDialogError] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  // The course whose scorecards and actions are showing, and whether the creator's course controls are
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [editingCourse, setEditingCourse] = useState<any>(null);
  const [scorecardCourse, setScorecardCourse] = useState<any>(null);
  const [formatDraft, setFormatDraft] = useState<TournamentFormat | null>(null);
  const [email, setEmail] = useState('');
  const [emailSentTo, setEmailSentTo] = useState('');
  const [renewName, setRenewName] = useState('');
  const [selectedPastPlayers, setSelectedPastPlayers] = useState<string[]>([]);

  const isMember = !!tournament;
  const loadSeries = useCallback(async () => {
    const result = await api(API_ENDPOINTS.tournamentSeries(tournamentId), sessionToken);
    if (result.ok) setSeries(result.data);
  }, [tournamentId, sessionToken]);
  useEffect(() => {
    if (isMember) loadSeries();
  }, [isMember, loadSeries]);

  if (!tournament) {
    // Following an invite link to a tournament you're not in yet
    if (error?.status === 403) {
      return (
        <View style={styles.container}>
          <JoinTournament tournamentId={tournamentId} sessionToken={sessionToken} onJoined={refresh} onHome={() => navigation.replace('home', {})} />
        </View>
      );
    }
    return (
      <View style={styles.container}>
        <ClubHeader large onBack={() => navigation.goBack()} title={initialName || 'Tournament'} />
        <View style={styles.body}>
          {isLoading ? <Text style={styles.loading}>Loading...</Text> : (
            <ErrorBox
              message={error?.status === 404 ? "This tournament doesn't exist any more. Check the code or link with whoever sent it." : error?.message || 'Could not load the tournament.'}
              onRetry={refresh}
            />
          )}
        </View>
      </View>
    );
  }

  const courses: any[] = tournament.courses || [];
  const isCompleted = tournament.status === 'completed';
  const isCreator = tournament.createdBy === user?.id;
  const isLatestSeason = !!series && series.seasons[series.seasons.length - 1]?.id === tournament.id;
  const format = formatOf(tournament);
  const standings = playerStandings(tournament, courses);
  const hasRankings = standings.some(standing => standing.position !== null);
  const scorecards: any[] = tournament.scorecards || [];
  const openScorecards = scorecards.filter(sc => !sc.submitted && courses.some(course => course.id === sc.courseId));
  const removedCourses: any[] = tournament.removedCourses || [];

  const open = (next: OpenDialog) => {
    setDialogError('');
    setDialog(next);
  };
  const close = () => setDialog(null);

  // Sends a change; the reply holds the updated tournament. Problems show in the open pop-up, or in one of their own.
  const send = async (url: string, method: string, body?: any, failTitle?: string): Promise<any> => {
    setIsBusy(true);
    setDialogError('');
    const result = await api(url, sessionToken, method, body);
    setIsBusy(false);
    if (!result.ok) {
      if (failTitle) showAlert(failTitle, result.error);
      else setDialogError(result.error);
      return null;
    }
    if (result.data.tournament?.id === tournament.id) setTournament(result.data.tournament);
    return result.data;
  };

  // Shares a link that opens the tournament (after sign-in), using the phone's share sheet where there is one
  const share = async () => {
    const link = typeof window !== 'undefined' && window.location ? `${window.location.origin}/?tournament=${tournament.id}` : '';
    const text = `Join ${tournament.name} on Caddie. Tournament code: ${tournament.id}`;
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    try {
      if (nav?.share) {
        await nav.share({ title: tournament.name, text, url: link || undefined });
        return;
      }
      await nav.clipboard.writeText(link ? `${text}\n${link}` : text);
      setShareMessage('Invite link copied. Paste it into your group chat.');
    } catch (problem: any) {
      if (problem?.name === 'AbortError') return; // share sheet closed
      setShareMessage(`Share this code: ${tournament.id}${link ? `, or this link: ${link}` : ''}`);
    }
  };

  // ── Courses ──────────────────────────────────────────────────────────────
  const roundsOn = (courseId: string) => {
    const played = (scores: any) => Object.values(scores || {}).some(isScored);
    const guests = scorecards.filter(sc => sc.courseId === courseId).flatMap(sc => Object.values(sc.guestScores || {}));
    return Object.values(tournament.scores || {}).map((byCourse: any) => byCourse?.[courseId]).concat(guests).filter(played).length;
  };

  const removeCourse = (course: any) => {
    const rounds = roundsOn(course.id);
    confirmAction({
      title: `Remove ${course.name}?`,
      message: rounds > 0
        ? `${plural(rounds, 'player')} ${rounds === 1 ? 'has' : 'have'} scores here, and they'll stop counting in the standings. You can restore the course, scores and all, from Manage.`
        : 'Nobody has scores here yet. You can restore the course from Manage.',
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: () => send(API_ENDPOINTS.removeCourse(tournament.id, course.id), 'DELETE', undefined, 'Could not remove the course'),
    });
  };

  const moveCourse = (index: number, by: number) => {
    const order = courses.map(course => course.id);
    order.splice(index + by, 0, ...order.splice(index, 1));
    send(API_ENDPOINTS.reorderCourses(tournament.id), 'PUT', { courseOrder: order }, 'Could not move the course');
  };

  // ── Scorecards ───────────────────────────────────────────────────────────
  const openScorecard = (scorecardId: string) => navigation.navigate('GroupScorecard', { tournamentId: tournament.id, scorecardId });

  const createScorecard = async (draft: GroupDraft): Promise<string | null> => {
    const result = await api(API_ENDPOINTS.createScorecard(tournament.id), sessionToken, 'POST', { courseId: scorecardCourse.id, ...draft });
    if (!result.ok) return result.error;
    setTournament(result.data.tournament);
    setScorecardCourse(null);
    openScorecard(result.data.scorecard.id);
    return null;
  };

  const deleteScorecard = (sc: any) => {
    const guests = (sc.guestPlayers || []).filter((guest: any) => Object.values(sc.guestScores?.[guest.id] || {}).some(isScored));
    confirmAction({
      title: 'Delete this scorecard?',
      message: `Players keep the scores they've entered.${guests.length > 0 ? ` The scores for ${guests.map((g: any) => g.name).join(' and ')} go with it, as guests' scores are only on the card.` : ''}`,
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: () => send(API_ENDPOINTS.deleteScorecard(tournament.id, sc.id), 'DELETE', undefined, 'Could not delete the scorecard'),
    });
  };

  // ── Tournament ───────────────────────────────────────────────────────────
  const saveFormat = async () => {
    if (await send(API_ENDPOINTS.tournamentFormat(tournament.id), 'PUT', { format: formatDraft })) close();
  };

  const endTournament = async () => {
    const recipient = email.trim();
    const data = await send(API_ENDPOINTS.endTournament(tournament.id), 'POST', { email: recipient });
    if (!data) return;
    if (data.emailSent) setEmailSentTo(recipient);
    else setDialogError(`The tournament has ended, but the email could not be sent: ${data.emailError}`);
  };

  const openRenew = () => {
    // "LIT 2026" becomes "LIT 2027"; a name without a year is left for the creator to edit
    setRenewName(tournament.name.replace(/(.*)\b((?:19|20)\d{2})\b/, (_: string, before: string, year: string) => before + (Number(year) + 1)));
    open('renew');
  };
  const renew = async () => {
    const data = await send(API_ENDPOINTS.renewTournament(tournament.id), 'POST', { name: renewName.trim() });
    if (!data) return;
    close();
    navigation.navigate('TournamentDetail', { tournamentId: data.tournament.id, tournamentName: data.tournament.name });
  };

  const addPastPlayers = async () => {
    if (!(await send(API_ENDPOINTS.addPastPlayers(tournament.id), 'POST', { playerIds: selectedPastPlayers }))) return;
    close();
    setSelectedPastPlayers([]);
    loadSeries();
  };

  const leave = () => confirmAction({
    title: `Leave ${tournament.name}?`,
    message: 'You come off the standings and scorecards. Your scores are kept, and come back if you join again.',
    confirmLabel: 'Leave',
    destructive: true,
    onConfirm: async () => {
      if (await send(API_ENDPOINTS.tournamentPlayer(tournament.id, user.id), 'DELETE', undefined, 'Could not leave the tournament')) navigation.replace('home', {});
    },
  });

  const standingNote = (standing: PlayerStanding) => {
    if (standing.value !== null) return countedText(standing.roundsCounted, format);
    return standing.rounds.some(Boolean) ? 'on the course' : 'not started';
  };

  const renderCourse = (course: any, index: number) => {
    const expanded = expandedCourseId === course.id;
    const tee = teeOf(tournament, course);
    const cards = scorecards.filter(sc => sc.courseId === course.id);
    const status = cards.some(sc => !sc.submitted) ? 'in play' : standings.some(standing => standing.rounds[index]?.complete) ? 'played' : '';

    return (
      <View key={course.id} style={[styles.rowBorder, index === courses.length - 1 && { borderBottomWidth: 0 }]}>
        <TouchableOpacity
          style={styles.courseHead}
          onPress={() => setExpandedCourseId(expanded ? null : course.id)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${course.name}, scorecards`}
        >
          <Text style={styles.courseNumber}>{index + 1}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.name}>{course.name}</Text>
            <Text style={styles.meta}>Par {course.totalPar}{tee?.name ? `, ${tee.name} tees` : ''}{status ? `, ${status}` : ''}</Text>
          </View>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
        </TouchableOpacity>

        {managing && isCreator && (
          <View style={styles.courseBody}>
            {(course.tees || []).length > 1 && (
              <View style={styles.tees}>
                {course.tees.map((option: any, i: number) => {
                  const selected = option === tee;
                  return (
                    <TouchableOpacity
                      key={i}
                      style={[styles.tee, selected && styles.teeSelected]}
                      onPress={() => send(API_ENDPOINTS.setTee(tournament.id, course.id), 'PUT', { selectedTeeIndex: i }, 'Could not change the tees')}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.teeText, selected && { color: colors.onGreen }]}>{option.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <View style={styles.manageRow}>
              <TouchableOpacity style={[styles.iconButton, index === 0 && styles.disabled]} onPress={() => moveCourse(index, -1)} disabled={index === 0 || isBusy} accessibilityRole="button" accessibilityLabel={`Move ${course.name} up`}>
                <Icon name="arrow-up" size={18} color={colors.green} />
              </TouchableOpacity>
              <TouchableOpacity style={[styles.iconButton, index === courses.length - 1 && styles.disabled]} onPress={() => moveCourse(index, 1)} disabled={index === courses.length - 1 || isBusy} accessibilityRole="button" accessibilityLabel={`Move ${course.name} down`}>
                <Icon name="arrow-down" size={18} color={colors.green} />
              </TouchableOpacity>
              <View style={{ flex: 1 }} />
              <LinkButton label="Edit holes" onPress={() => setEditingCourse(course)} style={{ marginRight: 8 }} />
              <LinkButton label="Remove" danger onPress={() => removeCourse(course)} />
            </View>
          </View>
        )}

        {expanded && (
          <View style={styles.courseBody}>
            {cards.map(sc => (
              <View key={sc.id} style={styles.scorecard}>
                <TouchableOpacity style={{ flex: 1, paddingVertical: 8 }} onPress={() => openScorecard(sc.id)} accessibilityRole="button" activeOpacity={0.7}>
                  <Text style={styles.scorecardPlayers}>{Object.values(sc.playerNames).join(', ')}</Text>
                  <Text style={styles.meta}>{sc.submitted ? 'Submitted' : 'In progress'}</Text>
                </TouchableOpacity>
                {(sc.createdBy === user?.id || isCreator) && (
                  <TouchableOpacity style={styles.plainIcon} onPress={() => deleteScorecard(sc)} accessibilityRole="button" accessibilityLabel="Delete scorecard">
                    <Icon name="trash-2" size={17} color={colors.muted} />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <View style={styles.courseActions}>
              {!isCompleted && <Button label="New scorecard" onPress={() => setScorecardCourse(course)} style={{ flex: 1 }} />}
              <Button variant="secondary" label="My card" onPress={() => navigation.navigate('CourseScorecard', { tournamentId: tournament.id, courseId: course.id })} style={{ flex: 1 }} />
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
        <ClubHeader
          large
          onBack={() => navigation.goBack()}
          title={tournament.name}
          meta={`${plural(courses.length, 'course')}, ${plural(tournament.players.length, 'player')}${isCompleted ? ', finished' : `. Code ${tournament.id}`}`}
          right={isCompleted ? undefined : <HeaderButton icon="share" label="Invite" onPress={share} />}
        >
          {/* The competition this season belongs to: tap for its page, hold to rename it (creator) */}
          {series && series.seasons.length > 1 && (
            <TouchableOpacity
              style={styles.seriesButton}
              onPress={() => navigation.navigate('Series', { tournamentId: tournament.id, seriesName: series.seriesName })}
              onLongPress={isCreator ? () => navigation.navigate('Series', { tournamentId: tournament.id, seriesName: series.seriesName, rename: true }) : undefined}
              delayLongPress={500}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityHint={isCreator ? 'Hold to rename' : undefined}
            >
              <Text style={styles.seriesText} numberOfLines={1}>{series.seriesName}: {series.seasons.length} seasons</Text>
              <Icon name="chevron-right" size={18} color={colors.onGreen} />
            </TouchableOpacity>
          )}
        </ClubHeader>

        <View style={styles.body}>
          {!!shareMessage && <Text style={styles.shareMessage}>{shareMessage}</Text>}

          {/* Straight after creating: the two things to do next */}
          {justCreated && tournament.players.length <= 1 && (
            <View style={[styles.card, styles.welcome]}>
              <Text style={styles.welcomeTitle}>Your tournament is ready</Text>
              <Text style={styles.welcomeText}>Add the courses you'll play, then invite your group. They join from the link, or with the code {tournament.id}.</Text>
              <Button label="Invite players" icon="share" onPress={share} style={{ marginTop: 14 }} />
            </View>
          )}

          {openScorecards.length > 0 && (
            <View style={styles.section}>
              <SectionHeader title="In play" />
              <View style={styles.card}>
                {openScorecards.map((sc, i) => (
                  <View key={sc.id} style={[styles.rowBorder, styles.inPlay, i === openScorecards.length - 1 && { borderBottomWidth: 0 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.name}>{sc.courseName}</Text>
                      <Text style={styles.meta} numberOfLines={2}>{Object.values(sc.playerNames).join(', ')}</Text>
                    </View>
                    <Button label={sc.playerIds.includes(user?.id) ? 'Resume' : 'View'} variant={sc.playerIds.includes(user?.id) ? 'primary' : 'secondary'} onPress={() => openScorecard(sc.id)} style={{ minHeight: 44 }} />
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.section}>
            <SectionHeader
              title={isCompleted ? 'Final standings' : 'Standings'}
              action={courses.length > 0 ? 'Full leaderboard' : undefined}
              onAction={() => navigation.navigate('FullLeaderboard', { tournamentId: tournament.id })}
            />
            <View style={styles.card}>
              {standings.map((standing, i) => {
                const isFirst = standing.position === 1;
                return (
                  <View key={standing.player.id} style={[styles.standing, styles.rowBorder, i === standings.length - 1 && { borderBottomWidth: 0 }, isFirst && styles.standingFirst]}>
                    <Text style={[styles.position, isFirst && styles.positionFirst]}>{positionText(standing)}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.name, isFirst && styles.nameFirst]} numberOfLines={2}>
                        {standing.player.username}{standing.player.id === user?.id ? <Text style={styles.you}> (you)</Text> : null}
                      </Text>
                      {isFirst && isCompleted && <Text style={styles.winner}>{standing.tied ? 'Joint winner' : 'Winner'}</Text>}
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      {standing.value !== null && <Text style={[styles.result, isFirst && styles.resultFirst]}>{formatValue(standing.value, format)}</Text>}
                      <Text style={styles.meta}>{standingNote(standing)}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
            <View style={styles.formatRow}>
              <Text style={styles.formatText}>{describeFormat(format)}.{!hasRankings && courses.length > 0 ? ' Positions appear once someone finishes a round.' : ''}</Text>
              {isCreator && <LinkButton label="Change scoring" onPress={() => { setFormatDraft(format); open('format'); }} />}
            </View>
            <RefreshNote loadedAt={loadedAt} error={error} live={false} />
          </View>

          <View style={styles.section}>
            <SectionHeader
              title="Courses"
              action={isCreator && courses.length + removedCourses.length > 0 ? (managing ? 'Done' : 'Manage') : undefined}
              onAction={() => setManaging(on => !on)}
            />
            <View style={styles.card}>
              {courses.map(renderCourse)}
              {courses.length === 0 && <Text style={styles.empty}>No courses yet. Add each course you'll play.</Text>}
            </View>
            {!isCompleted && <Button variant={courses.length === 0 ? 'primary' : 'secondary'} icon="plus" label="Add a course" onPress={() => { open('addCourse'); loadSeries(); }} style={{ marginTop: 10 }} />}
            {managing && isCreator && removedCourses.length > 0 && (
              <View style={{ marginTop: 16 }}>
                <Text style={styles.subheading}>Removed courses</Text>
                <View style={styles.card}>
                  {removedCourses.map(({ course }, i) => (
                    <View key={course.id} style={[styles.rowBorder, styles.removed, i === removedCourses.length - 1 && { borderBottomWidth: 0 }]}>
                      <Text style={[styles.name, { flex: 1 }]}>{course.name}</Text>
                      <LinkButton label="Restore" onPress={() => send(API_ENDPOINTS.restoreCourse(tournament.id, course.id), 'POST', undefined, 'Could not restore the course')} disabled={isBusy} />
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>

          <View style={styles.actions}>
            {isCreator && isCompleted && isLatestSeason && <Button label="Renew for next season" onPress={openRenew} />}
            {isCreator && !isCompleted && (series?.pastPlayers.length || 0) > 0 && (
              <Button variant="secondary" label="Add players from previous seasons" onPress={() => open('pastPlayers')} />
            )}
            {isCreator && <Button variant="secondary" label={isCompleted ? 'Email results' : 'End tournament'} onPress={() => { setEmailSentTo(''); open('end'); }} />}
            {isCreator && <Button variant="secondary" label="Manage tournament" onPress={() => open('manage')} />}
            {!isCreator && !isCompleted && <LinkButton label="Leave tournament" danger onPress={leave} style={{ alignSelf: 'center' }} />}
          </View>
        </View>
      </ScrollView>

      <Dialog
        visible={dialog === 'format'}
        onClose={close}
        title="Scoring"
        subtitle="Only the leaderboards change. Every score already entered stays as it is."
        actions={(
          <>
            <Button variant="secondary" label="Cancel" onPress={close} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Saving...' : 'Save'} onPress={saveFormat} disabled={isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        {formatDraft && <FormatPicker value={formatDraft} onChange={setFormatDraft} />}
        <ErrorText>{dialogError}</ErrorText>
      </Dialog>

      <Dialog
        visible={dialog === 'end'}
        onClose={close}
        title={emailSentTo ? 'Results sent' : isCompleted ? 'Email results' : 'End tournament'}
        subtitle={emailSentTo ? `The final results are on their way to ${emailSentTo}.`
          : isCompleted ? 'Sends the final standings, round by round scores and a link to the tournament.'
          : `Locks the scores for everyone but you, and emails the final results.${openScorecards.length > 0 ? ` ${plural(openScorecards.length, 'scorecard')} ${openScorecards.length === 1 ? "hasn't" : "haven't"} been submitted yet.` : ''}`}
        actions={emailSentTo ? <Button label="Done" onPress={close} style={{ flex: 1 }} /> : (
          <>
            <Button variant="secondary" label="Cancel" onPress={close} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Sending...' : isCompleted ? 'Send' : 'End and send'} onPress={endTournament} disabled={!email.trim() || isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        {!emailSentTo && (
          <Field
            style={{ marginTop: 16 }}
            placeholder="name@example.com"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="Email address"
          />
        )}
        <ErrorText>{dialogError}</ErrorText>
      </Dialog>

      <Dialog
        visible={dialog === 'renew'}
        onClose={close}
        title="Renew for next season"
        subtitle={`Starts a new season linked to ${tournament.name}. You can then add its players and courses again.`}
        actions={(
          <>
            <Button variant="secondary" label="Cancel" onPress={close} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Creating...' : 'Create season'} onPress={renew} disabled={!renewName.trim() || isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        <Field style={{ marginTop: 16 }} value={renewName} onChangeText={setRenewName} maxLength={80} autoFocus accessibilityLabel="New season name" />
        <ErrorText>{dialogError}</ErrorText>
      </Dialog>

      <Dialog
        visible={dialog === 'pastPlayers'}
        onClose={close}
        title="Add players"
        subtitle="From previous seasons"
        actions={(
          <>
            <Button variant="secondary" label="Cancel" onPress={close} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Adding...' : `Add ${selectedPastPlayers.length || ''}`.trim()} onPress={addPastPlayers} disabled={selectedPastPlayers.length === 0 || isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        <LinkButton
          label={selectedPastPlayers.length === series?.pastPlayers.length ? 'Select none' : 'Select all'}
          onPress={() => setSelectedPastPlayers(selectedPastPlayers.length === series?.pastPlayers.length ? [] : (series?.pastPlayers || []).map(p => p.id))}
        />
        {(series?.pastPlayers || []).map(player => {
          const checked = selectedPastPlayers.includes(player.id);
          return (
            <CheckRow
              key={player.id}
              label={player.username}
              checked={checked}
              onPress={() => setSelectedPastPlayers(prev => (checked ? prev.filter(id => id !== player.id) : [...prev, player.id]))}
            />
          );
        })}
        <ErrorText>{dialogError}</ErrorText>
      </Dialog>

      {dialog === 'addCourse' && (
        <AddCourseDialog
          tournamentId={tournament.id}
          sessionToken={sessionToken}
          pastCourses={series?.pastCourses || []}
          onClose={close}
          onAdded={(course, needsHoles) => {
            close();
            setExpandedCourseId(course.id);
            if (needsHoles) setEditingCourse(course);
          }}
        />
      )}
      {dialog === 'manage' && (
        <ManageTournamentDialog tournament={tournament} sessionToken={sessionToken} onClose={close} onDeleted={() => navigation.replace('home', {})} />
      )}
      {editingCourse && (
        <EditHolesDialog tournamentId={tournament.id} sessionToken={sessionToken} course={editingCourse} onClose={() => setEditingCourse(null)} />
      )}
      {scorecardCourse && (
        <GroupEditor
          title="New scorecard"
          subtitle={scorecardCourse.name}
          saveLabel="Start"
          players={tournament.players}
          userId={user?.id}
          keepUser
          initial={{ playerIds: user?.id ? [user.id] : [], guestPlayers: [], sideGame: null }}
          onSave={createScorecard}
          onClose={() => setScorecardCourse(null)}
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
  body: {
    paddingHorizontal: 12,
  },
  loading: {
    marginTop: 24,
    fontSize: 15,
    color: colors.muted,
  },
  section: {
    marginTop: 22,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  rowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  disabled: {
    opacity: 0.35,
  },
  name: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.ink,
  },
  meta: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  subheading: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 8,
  },
  empty: {
    padding: 18,
    fontSize: 15,
    color: colors.muted,
  },

  seriesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 6,
    minHeight: 40,
    marginTop: 12,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.onGreenBorder,
  },
  seriesText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: colors.onGreen,
  },
  shareMessage: {
    marginTop: 14,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
  },
  welcome: {
    marginTop: 16,
    padding: 18,
  },
  welcomeTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  welcomeText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginTop: 6,
  },

  // Standings
  standing: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 56,
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  standingFirst: {
    minHeight: 72,
  },
  position: {
    width: 32,
    fontSize: 16,
    fontWeight: '600',
    color: colors.muted,
  },
  positionFirst: {
    color: colors.brass,
    fontSize: 20,
    fontWeight: '700',
  },
  nameFirst: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
  },
  you: {
    fontWeight: '400',
    color: colors.muted,
  },
  winner: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
  },
  result: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '700',
    color: colors.ink,
  },
  resultFirst: {
    fontSize: 28,
    lineHeight: 33,
    color: colors.green,
  },
  formatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
  },
  formatText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },

  inPlay: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },

  // Courses
  courseHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 62,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  courseNumber: {
    width: 20,
    fontSize: 16,
    fontWeight: '600',
    color: colors.muted,
  },
  courseBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  scorecard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
  scorecardPlayers: {
    fontSize: 15,
    lineHeight: 20,
    color: colors.ink,
  },
  courseActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  tees: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  tee: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  teeSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  teeText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  manageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plainIcon: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  removed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
  },

  actions: {
    marginTop: 30,
    gap: 10,
  },
});
