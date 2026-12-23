import React, { useCallback, useEffect, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, HeaderButton, SectionHeader, Button, Icon, Dialog, Field, ErrorText, ErrorBox, CheckRow, LinkButton } from '../components/ui';
import { colors, fonts, radius, shadow } from '../theme';
import { AppNavigation, AppRoute } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { setTournament, useTournament } from '../services/tournamentStore';
import { showAlert, confirmAction } from '../utils/notify';
import { playerStandings, formatOf, formatValue, describeFormat, countedText, leadersOf, positionText, isScored, TournamentFormat, PlayerStanding } from '../utils/scoring';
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
        <ClubHeader onBack={() => navigation.goBack()} eyebrow="Tournament" title={initialName || 'Tournament'} />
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
  // Whoever is in front goes on the card at the top (more than one if they're level); the rest are listed under it
  const leaders = leadersOf(standings);
  const leader = leaders[0] || null;
  const chasers = standings.filter(standing => !leaders.includes(standing));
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
    return standing.rounds.some(Boolean) ? 'in progress' : 'no rounds yet';
  };
  const leaderLabel = isCompleted ? (leaders.length > 1 ? 'Joint winners' : 'Winner') : leaders.length > 1 ? 'Joint leaders' : 'Leading';
  const valueLabel = `${format.bestOf ? 'avg ' : ''}${format.scoring === 'stableford' ? 'points' : format.scoring === 'net' ? 'net to par' : 'to par'}`;

  const renderCourse = (course: any, index: number) => {
    const expanded = expandedCourseId === course.id;
    const tee = teeOf(tournament, course);
    const cards = scorecards.filter(sc => sc.courseId === course.id);
    const status = cards.some(sc => !sc.submitted) ? 'In play' : standings.some(standing => standing.rounds[index]?.complete) ? 'Played' : '';

    return (
      <View key={course.id} style={[styles.courseRow, index < courses.length - 1 && styles.rowDivider]}>
        <TouchableOpacity
          style={styles.courseHead}
          onPress={() => setExpandedCourseId(expanded ? null : course.id)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          accessibilityLabel={`${course.name}, scorecards`}
        >
          <Text style={styles.courseIndex}>{index + 1}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.courseName}>{course.name}</Text>
            <Text style={styles.courseMeta}>Par {course.totalPar}{tee?.name ? ` · ${tee.name} tees` : ''}{status ? ` · ${status}` : ''}</Text>
          </View>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
        </TouchableOpacity>

        {managing && isCreator && (
          <View style={styles.manageArea}>
            {(course.tees || []).length > 1 && (
              <View style={styles.teeRow}>
                {course.tees.map((option: any, i: number) => {
                  const selected = option === tee;
                  return (
                    <TouchableOpacity
                      key={i}
                      style={[styles.chip, selected && styles.chipSelected]}
                      onPress={() => send(API_ENDPOINTS.setTee(tournament.id, course.id), 'PUT', { selectedTeeIndex: i }, 'Could not change the tees')}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{option.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <View style={styles.manageButtons}>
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
              <View key={sc.id} style={styles.scorecardRow}>
                <TouchableOpacity style={styles.scorecardMain} onPress={() => openScorecard(sc.id)} accessibilityRole="button" activeOpacity={0.7}>
                  <Icon name={sc.submitted ? 'check-circle' : 'edit-3'} size={16} color={sc.submitted ? colors.green : colors.brass} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.scorecardPlayers} numberOfLines={1}>{Object.values(sc.playerNames).join(', ')}</Text>
                    <Text style={styles.scorecardMeta}>{sc.submitted ? 'Submitted' : 'In progress'} · by {sc.createdByName}</Text>
                  </View>
                </TouchableOpacity>
                {(sc.createdBy === user?.id || isCreator) && (
                  <TouchableOpacity style={styles.iconButtonPlain} onPress={() => deleteScorecard(sc)} accessibilityRole="button" accessibilityLabel="Delete scorecard">
                    <Icon name="trash-2" size={17} color={colors.muted} />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <View style={styles.courseActions}>
              {!isCompleted && <Button label="New scorecard" onPress={() => setScorecardCourse(course)} style={styles.courseActionButton} />}
              <Button variant="secondary" label="My card" onPress={() => navigation.navigate('CourseScorecard', { tournamentId: tournament.id, courseId: course.id })} style={styles.courseActionButton} />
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
          onBack={() => navigation.goBack()}
          eyebrow={isCompleted ? 'Final results' : 'Tournament'}
          title={tournament.name}
          meta={`${plural(courses.length, 'course')} · ${plural(tournament.players.length, 'player')} · Code ${tournament.id}`}
          overlap={leader ? 56 : 0}
          right={isCompleted ? undefined : <HeaderButton icon="share" label="Invite" onPress={share} />}
        >
          {/* This season, then the competition it belongs to: tap for its page, hold to rename it (creator) */}
          {series && series.seasons.length > 1 && (
            <View style={styles.seasonRow}>
              <View style={[styles.seasonChip, styles.seasonChipCurrent]}>
                <Text style={[styles.seasonChipText, styles.seasonChipTextCurrent]} numberOfLines={1}>{tournament.name}</Text>
              </View>
              <TouchableOpacity
                style={[styles.seasonChip, styles.seriesChip]}
                onPress={() => navigation.navigate('Series', { tournamentId: tournament.id, seriesName: series.seriesName })}
                onLongPress={isCreator ? () => navigation.navigate('Series', { tournamentId: tournament.id, seriesName: series.seriesName, rename: true }) : undefined}
                delayLongPress={500}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`${series.seriesName}: all seasons and stats`}
                accessibilityHint={isCreator ? 'Hold to rename' : undefined}
              >
                <Icon name="award" size={15} color={colors.brassLight} />
                <Text style={styles.seasonChipText} numberOfLines={1}>{series.seriesName}</Text>
                <Icon name="chevron-right" size={16} color={colors.cream} />
              </TouchableOpacity>
            </View>
          )}
        </ClubHeader>

        {leader && (
          <View style={styles.leaderCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.leaderEyebrow}>{leaderLabel}</Text>
              <Text style={styles.leaderName} numberOfLines={leaders.length > 1 ? 3 : 1}>{leaders.map(({ player }) => player.username).join(' & ')}</Text>
              <Text style={styles.leaderMeta}>
                {format.bestOf ? `Best ${plural(leader.roundsCounted, 'round')}` : plural(leader.roundsCounted, 'round')}{leaders.length === 1 ? ` · ${plural(leader.birdies, 'birdie')}` : ''}
              </Text>
            </View>
            <View style={styles.leaderScoreBlock}>
              <Text style={styles.leaderScore}>{formatValue(leader.value, format)}</Text>
              <Text style={styles.leaderScoreLabel}>{valueLabel}</Text>
            </View>
          </View>
        )}

        <View style={styles.body}>
          {!!shareMessage && <Text style={styles.shareMessage}>{shareMessage}</Text>}

          {/* Straight after creating: the two things to do next */}
          {justCreated && tournament.players.length <= 1 && (
            <View style={styles.welcomeBox}>
              <Text style={styles.welcomeTitle}>Tournament created</Text>
              <Text style={styles.welcomeText}>Add the courses you'll play, then invite your group. They join with the code {tournament.id} or the invite link.</Text>
              <Button label="Invite players" icon="share" onPress={share} />
            </View>
          )}

          <View style={styles.section}>
            <SectionHeader
              title="Standings"
              action={courses.length > 0 ? 'Full leaderboard ›' : undefined}
              onAction={() => navigation.navigate('FullLeaderboard', { tournamentId: tournament.id })}
            />
            <View style={styles.card}>
              {chasers.map((standing, i) => (
                <View key={standing.player.id} style={[styles.standRow, i < chasers.length - 1 && styles.rowDivider]}>
                  <Text style={styles.standRank}>{positionText(standing)}</Text>
                  <Text style={styles.standName} numberOfLines={1}>{standing.player.username}</Text>
                  <View style={styles.standRight}>
                    <Text style={styles.standAvg}>{formatValue(standing.value, format)}</Text>
                    <Text style={styles.standSub}>{standingNote(standing)}</Text>
                  </View>
                </View>
              ))}
              {chasers.length === 0 && <Text style={styles.cardEmpty}>{leaders.length > 1 ? 'Everyone is level' : 'Only one player so far'}</Text>}
            </View>
            <View style={styles.formatRow}>
              <Text style={styles.formatText}>{describeFormat(format)}{!leader && courses.length > 0 ? '. Rankings start once someone finishes a round.' : ''}</Text>
              {isCreator && (
                <TouchableOpacity style={styles.formatChange} onPress={() => { setFormatDraft(format); open('format'); }} accessibilityRole="button" accessibilityLabel="Change how the tournament is scored">
                  <Text style={styles.formatChangeText}>Change</Text>
                </TouchableOpacity>
              )}
            </View>
            <RefreshNote loadedAt={loadedAt} error={error} live={false} />
          </View>

          {openScorecards.length > 0 && (
            <View style={styles.section}>
              <SectionHeader title="In play" />
              {openScorecards.map(sc => {
                const isMine = sc.playerIds.includes(user?.id);
                return (
                  <View key={sc.id} style={[styles.card, styles.inPlayCard]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.inPlayCourse}>{sc.courseName}</Text>
                      <Text style={styles.inPlayPlayers} numberOfLines={2}>{Object.values(sc.playerNames).join(', ')}</Text>
                    </View>
                    <Button label={isMine ? 'Resume' : 'View'} variant={isMine ? 'primary' : 'secondary'} onPress={() => openScorecard(sc.id)} style={styles.resumeButton} />
                  </View>
                );
              })}
            </View>
          )}

          <View style={styles.section}>
            <SectionHeader
              title="Courses"
              action={isCreator && courses.length + removedCourses.length > 0 ? (managing ? 'Done' : 'Manage') : undefined}
              onAction={() => setManaging(on => !on)}
            />
            {courses.length === 0 ? (
              <View style={[styles.card, styles.emptyState]}>
                <Icon name="flag" size={28} color={colors.brass} />
                <Text style={styles.emptyText}>No courses yet</Text>
                <Text style={styles.emptySubtext}>Add each course you'll play in this tournament</Text>
                {!isCompleted && <Button label="Add your first course" icon="plus" onPress={() => { open('addCourse'); loadSeries(); }} style={styles.emptyAddButton} />}
              </View>
            ) : (
              <View style={styles.card}>{courses.map(renderCourse)}</View>
            )}
            {!isCompleted && courses.length > 0 && <Button variant="quiet" icon="plus" label="Add a course" onPress={() => { open('addCourse'); loadSeries(); }} style={styles.addCourseButton} />}
            {managing && isCreator && removedCourses.length > 0 && (
              <View style={{ marginTop: 16 }}>
                <SectionHeader title="Removed courses" />
                <View style={styles.card}>
                  {removedCourses.map(({ course }, i) => (
                    <View key={course.id} style={[styles.removedRow, i < removedCourses.length - 1 && styles.rowDivider]}>
                      <Text style={[styles.courseName, { flex: 1 }]}>{course.name}</Text>
                      <LinkButton label="Restore" onPress={() => send(API_ENDPOINTS.restoreCourse(tournament.id, course.id), 'POST', undefined, 'Could not restore the course')} disabled={isBusy} />
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>

          <View style={styles.actions}>
            {isCreator && isCompleted && isLatestSeason && <Button label="Renew for next season" icon="refresh-cw" onPress={openRenew} />}
            {isCreator && !isCompleted && (series?.pastPlayers.length || 0) > 0 && (
              <Button variant="secondary" label={`Add players from previous seasons (${series?.pastPlayers.length})`} onPress={() => open('pastPlayers')} />
            )}
            {isCreator && <Button variant={isCompleted ? 'secondary' : 'danger'} icon={isCompleted ? 'mail' : 'flag'} label={isCompleted ? 'Email results' : 'End tournament'} onPress={() => { setEmailSentTo(''); open('end'); }} />}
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
            <Button variant="cancel" label="Cancel" onPress={close} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Saving...' : 'Save'} onPress={saveFormat} disabled={isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        {formatDraft && <View style={{ marginTop: 18 }}><FormatPicker value={formatDraft} onChange={setFormatDraft} /></View>}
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
            <Button variant="cancel" label="Cancel" onPress={close} style={{ flex: 1 }} />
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
            <Button variant="cancel" label="Cancel" onPress={close} style={{ flex: 1 }} />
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
            <Button variant="cancel" label="Cancel" onPress={close} style={{ flex: 1 }} />
            <Button label={isBusy ? 'Adding...' : `Add ${selectedPastPlayers.length || ''}`.trim()} onPress={addPastPlayers} disabled={selectedPastPlayers.length === 0 || isBusy} style={{ flex: 1 }} />
          </>
        )}
      >
        <LinkButton
          style={{ alignSelf: 'flex-end' }}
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
    paddingHorizontal: 16,
  },
  section: {
    marginTop: 26,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: 18,
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  disabled: {
    opacity: 0.4,
  },
  seasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  seasonChip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.creamBorder,
  },
  seriesChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  seasonChipCurrent: {
    backgroundColor: colors.cream,
    borderColor: colors.cream,
  },
  seasonChipText: {
    color: colors.cream,
    fontSize: 13,
    fontWeight: '500',
  },
  seasonChipTextCurrent: {
    color: colors.green,
    fontWeight: '600',
  },
  leaderCard: {
    marginTop: -56,
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: 20,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...shadow,
  },
  leaderEyebrow: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.brass,
  },
  leaderName: {
    fontFamily: fonts.display,
    fontSize: 32,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 36,
    marginTop: 4,
  },
  leaderMeta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  leaderScoreBlock: {
    alignItems: 'flex-end',
  },
  leaderScore: {
    fontFamily: fonts.display,
    fontSize: 54,
    fontWeight: '600',
    color: colors.green,
    lineHeight: 58,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  leaderScoreLabel: {
    fontSize: 12,
    color: colors.muted,
  },
  loading: {
    marginTop: 26,
    fontSize: 13,
    color: colors.muted,
  },
  shareMessage: {
    marginTop: 14,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  welcomeBox: {
    marginTop: 18,
    padding: 18,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brassLight,
    gap: 10,
  },
  welcomeTitle: {
    fontFamily: fonts.display,
    fontSize: 26,
    fontWeight: '600',
    color: colors.ink,
  },
  welcomeText: {
    fontSize: 14,
    color: colors.muted,
    lineHeight: 20,
  },
  standRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 58,
  },
  standRank: {
    width: 28,
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.muted,
  },
  standName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    color: colors.ink,
  },
  standRight: {
    alignItems: 'flex-end',
  },
  standAvg: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  standSub: {
    fontSize: 11,
    color: colors.muted,
  },
  formatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 6,
  },
  formatText: {
    flex: 1,
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
  },
  formatChange: {
    minHeight: 36,
    justifyContent: 'center',
    paddingLeft: 8,
  },
  formatChangeText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.brass,
  },
  cardEmpty: {
    paddingVertical: 18,
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
  },
  inPlayCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    marginBottom: 10,
  },
  inPlayCourse: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 26,
  },
  inPlayPlayers: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 4,
  },
  resumeButton: {
    minHeight: 44,
    paddingHorizontal: 20,
  },
  courseRow: {
    paddingVertical: 4,
  },
  courseHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 62,
  },
  courseIndex: {
    width: 22,
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.brass,
  },
  courseName: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  courseMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  manageArea: {
    paddingLeft: 36,
    paddingBottom: 10,
    gap: 10,
  },
  teeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  chipSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.muted,
  },
  chipTextSelected: {
    color: colors.cream,
  },
  manageButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonPlain: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  courseBody: {
    paddingLeft: 36,
    paddingBottom: 14,
    gap: 6,
  },
  scorecardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSunk,
    borderRadius: radius.sm,
    paddingLeft: 12,
  },
  scorecardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
  },
  scorecardPlayers: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.ink,
  },
  scorecardMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 1,
  },
  courseActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  courseActionButton: {
    flex: 1,
    paddingHorizontal: 12,
  },
  addCourseButton: {
    marginTop: 10,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 30,
    gap: 6,
  },
  emptyText: {
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    marginTop: 6,
  },
  emptySubtext: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  emptyAddButton: {
    marginTop: 12,
    alignSelf: 'stretch',
  },
  removedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 54,
  },
  actions: {
    marginTop: 30,
    gap: 10,
  },
});
