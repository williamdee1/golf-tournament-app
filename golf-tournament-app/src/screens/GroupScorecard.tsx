import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, Platform } from 'react-native';
import Text from '../components/Text';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { pendingSaves, useOutbox } from '../services/scoreOutbox';
import { api } from '../services/api';
import { isGuest, saveHandicap, saveKeyPrefix, savedTournament, saveScore, setTournament, useTournament } from '../services/tournamentStore';
import SaveStatusBanner from '../components/SaveStatusBanner';
import RoundCard from '../components/RoundCard';
import SideGameView from '../components/SideGameView';
import GroupEditor, { GroupDraft } from '../components/GroupEditor';
import { HandicapDialog, QuickScores, ScoreSlot, ScoreStepper } from '../components/ScoreEntry';
import { Button, ClubHeader, ErrorBox, HeaderButton, Icon, Segment } from '../components/ui';
import { confirmAction, showAlert } from '../utils/notify';
import { formatOf, formatToPar, holeNumberOf, HoleScores, isScored, roundStats, RoundStats, strokesReceived } from '../utils/scoring';
import { missingHoles, plural, teeOf, yardsOf } from '../utils/courses';
import { colors, fonts, radius, shadow, stripes } from '../theme';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type Mode = 'hole' | 'round' | 'sideGame';

// Width of a hole number in the row at the top, with its gap
const HOLE_STEP = 46;

// Everyone's scores on a scorecard, by player
const scoresOn = (tournament: any, scorecard: any): { [playerId: string]: HoleScores } =>
  Object.fromEntries((scorecard?.playerIds || []).map((id: string) => [
    id, (isGuest(id) ? scorecard.guestScores?.[id] : tournament.scores?.[id]?.[scorecard.courseId]) || {},
  ]));

export default function GroupScorecard({ navigation, route, user, sessionToken = '' }: Props) {
  const { tournamentId } = route.params;
  // Older history entries hold the whole scorecard rather than its id
  const scorecardId = route.params.scorecardId || route.params.scorecard?.id;
  const { tournament, isLoading, error, refresh } = useTournament(tournamentId, sessionToken);
  const outbox = useOutbox();

  const [holeIndex, setHoleIndex] = useState(0);
  const [mode, setMode] = useState<Mode>('hole');
  // The player whose row is open with the quick scores. None to start with: tap a player to open them.
  const [openPlayerId, setOpenPlayerId] = useState<string | null>(null);
  // Holes someone picked up on, marked with a * on this device
  const [pickups, setPickups] = useState<{ [playerAndHole: string]: boolean }>({});
  const [handicapPlayerId, setHandicapPlayerId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const scorecard = (tournament?.scorecards || []).find((sc: any) => sc.id === scorecardId);
  const course = (tournament?.courses || []).find((c: any) => c.id === scorecard?.courseId);
  const holes: any[] = course?.holes || [];
  const playerIds: string[] = scorecard?.playerIds || [];
  const scores = scoresOn(tournament, scorecard);

  // Open on the first hole someone still needs a score on: from the copy on this device, then again
  // once the latest has loaded, unless a hole has been chosen by then
  const choseHole = useRef(false);
  const hasCard = holes.length > 0;
  useEffect(() => {
    if (!hasCard || choseHole.current) return;
    const next = holes.findIndex((hole, i) => playerIds.some(id => !isScored(scores[id][holeNumberOf(hole, i)])));
    setHoleIndex(next !== -1 ? next : scorecard.submitted ? 0 : holes.length - 1);
  }, [hasCard, isLoading]);

  // Keep the current hole in view in the row of hole numbers
  const holeStrip = useRef<ScrollView>(null);
  const showCurrentHole = () => holeStrip.current?.scrollTo({ x: Math.max(0, (holeIndex - 3) * HOLE_STEP), animated: false });
  useEffect(showCurrentHole, [holeIndex, mode]);

  if (!tournament || !scorecard || !course || holes.length === 0) {
    const message = !tournament ? (isLoading ? '' : error?.message || 'Could not load the scorecard.')
      : !scorecard ? 'This scorecard has been deleted.'
      : !course ? 'This course has been removed from the tournament.'
      : 'This course has no holes yet. Add them from the tournament page.';
    return (
      <View style={styles.container}>
        <ClubHeader onBack={() => navigation.goBack()} title="Scorecard" />
        <View style={{ paddingHorizontal: 16 }}>
          {message ? <ErrorBox message={message} onRetry={tournament ? undefined : refresh} /> : <Text style={styles.loading}>Loading...</Text>}
        </View>
      </View>
    );
  }

  const format = formatOf(tournament);
  const tee = teeOf(tournament, course);
  const submitted = !!scorecard.submitted;
  const isEnded = tournament.status === 'completed' && tournament.createdBy !== user?.id;
  const locked = submitted || isEnded;
  const canEditGroup = !isEnded && (playerIds.includes(user?.id) || scorecard.createdBy === user?.id || tournament.createdBy === user?.id);

  const nameOf = (id: string): string => scorecard.playerNames?.[id] || 'Player';
  const handicaps: { [id: string]: number | undefined } = Object.fromEntries(playerIds.map(id => [
    id, isGuest(id) ? scorecard.guestHandicaps?.[id] : tournament.handicaps?.[id]?.[course.id],
  ]));
  const targetFor = (playerId: string) => ({ tournamentId, courseId: course.id, scorecardId, playerId, sessionToken });

  const hole = holes[holeIndex];
  const holeNumber = holeNumberOf(hole, holeIndex);
  const yards = yardsOf(hole, holeIndex, tee);
  const isLastHole = holeIndex === holes.length - 1;
  const scoredCount = playerIds.filter(id => isScored(scores[id][holeNumber])).length;

  const goToHole = (index: number) => {
    choseHole.current = true;
    setHoleIndex(index);
    setOpenPlayerId(null);
    setMode('hole');
  };

  const setScore = (playerId: string, score: number | null, pickedUp = false) => {
    choseHole.current = true;
    setPickups(prev => ({ ...prev, [`${playerId}|${holeNumber}`]: pickedUp }));
    saveScore(targetFor(playerId), holeNumber, score);
  };

  // A quick score or pick-up settles the hole for that player, so their row closes
  const setScoreAndClose = (playerId: string, score: number, pickedUp = false) => {
    setScore(playerId, score, pickedUp);
    setOpenPlayerId(null);
  };

  // A player's running total in the tournament's terms
  const runningTotal = (round: RoundStats) =>
    round.holesPlayed === 0 ? 'No scores yet'
      : `${format.scoring === 'stableford' ? plural(round.points, 'pt') : format.scoring === 'net' ? `Net ${formatToPar(round.netToPar)}` : formatToPar(round.toPar)} thru ${round.holesPlayed}`;

  const submit = async () => {
    setIsSubmitting(true);
    setSubmitError('');
    // Scores may have been entered on the other phones in the group since this one last checked
    await refresh();
    const latest = savedTournament(tournamentId) || tournament;
    const card = (latest.scorecards || []).find((sc: any) => sc.id === scorecardId) || scorecard;
    const latestScores = scoresOn(latest, card);
    setIsSubmitting(false);

    // Submitting locks the scores, so any still waiting on this phone would be refused
    const waiting = pendingSaves().filter(({ key }) => playerIds.some(id => key.startsWith(saveKeyPrefix(tournamentId, course.id, scorecardId, id)))).length;
    if (waiting > 0) {
      showAlert('Not everything is saved yet', `${plural(waiting, 'score')} on this phone ${waiting === 1 ? "hasn't" : "haven't"} reached the server. Submit the card once you have signal.`);
      return;
    }

    const missing = card.playerIds
      .map((id: string) => ({ name: nameOf(id), holes: missingHoles(holes, latestScores[id]) }))
      .filter((player: { holes: number[] }) => player.holes.length > 0);
    const send = async () => {
      setIsSubmitting(true);
      const result = await api(API_ENDPOINTS.submitScorecard(tournamentId, scorecardId), sessionToken, 'PATCH');
      if (result.ok) setTournament(result.data.tournament);
      else setSubmitError(result.error);
      setIsSubmitting(false);
    };
    if (missing.length > 0) {
      const lines = missing.map((player: { name: string; holes: number[] }) =>
        `${player.name}: ${player.holes.length === holes.length ? 'no scores' : `hole${player.holes.length === 1 ? '' : 's'} ${player.holes.join(', ')}`}`);
      confirmAction({
        title: 'Some scores are missing',
        message: `${lines.join('\n')}\n\nA round only counts in the standings once every hole has a score.`,
        cancelLabel: 'Keep scoring',
        confirmLabel: 'Submit anyway',
        onConfirm: send,
      });
    } else {
      confirmAction({
        title: 'Submit this scorecard?',
        message: 'This locks the scores. You can re-open the card if something needs fixing.',
        confirmLabel: 'Submit',
        onConfirm: send,
      });
    }
  };

  const reopen = () => confirmAction({
    title: 'Re-open this scorecard?',
    message: 'Scores can then be changed until it is submitted again.',
    confirmLabel: 'Re-open',
    onConfirm: async () => {
      setIsSubmitting(true);
      setSubmitError('');
      const result = await api(API_ENDPOINTS.unsubmitScorecard(tournamentId, scorecardId), sessionToken, 'PATCH');
      if (result.ok) setTournament(result.data.tournament);
      else setSubmitError(result.error);
      setIsSubmitting(false);
    },
  });

  const saveGroup = async (draft: GroupDraft): Promise<string | null> => {
    const result = await api(API_ENDPOINTS.updateScorecard(tournamentId, scorecardId), sessionToken, 'PUT', draft);
    if (!result.ok) return result.error;
    setTournament(result.data.tournament);
    setIsEditing(false);
    if (!result.data.scorecard.sideGame && mode === 'sideGame') setMode('hole');
    return null;
  };

  const renderPlayer = (playerId: string) => {
    const name = nameOf(playerId);
    const rawScore = scores[playerId][holeNumber];
    const score = isScored(rawScore) ? rawScore : undefined;
    const pickedUp = score !== undefined && !!pickups[`${playerId}|${holeNumber}`];
    const handicap = handicaps[playerId];
    const strokes = strokesReceived(handicap, hole.handicap);
    const hasUnsaved = outbox.failedKeys.some(key => key.startsWith(saveKeyPrefix(tournamentId, course.id, scorecardId, playerId)));
    const isOpen = !locked && openPlayerId === playerId;
    const entry = { hole, score, pickedUp, handicap: handicap ?? 0, playerName: name, onPickUp: (value: number) => setScoreAndClose(playerId, value, true) };

    return (
      <View key={playerId} style={[styles.playerRow, isOpen && styles.playerRowActive]}>
        <View style={styles.playerTop}>
          <TouchableOpacity
            style={styles.playerInfo}
            onPress={() => setOpenPlayerId(isOpen ? null : playerId)}
            disabled={locked}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${name}, quick scores`}
          >
            <Text style={styles.playerName} numberOfLines={1}>{name}{isGuest(playerId) ? ' (guest)' : ''}</Text>
            <Text style={styles.playerMeta} numberOfLines={1}>{runningTotal(roundStats(holes, scores[playerId], handicap))}</Text>
            {hasUnsaved && <Text style={styles.unsavedNote}>Not saved yet</Text>}
          </TouchableOpacity>
          <View style={styles.hcpBlock}>
            <TouchableOpacity
              style={styles.hcpChip}
              onPress={() => setHandicapPlayerId(playerId)}
              disabled={locked}
              accessibilityRole="button"
              accessibilityLabel={`Course handicap for ${name}`}
            >
              <Text style={styles.hcpChipText}>{handicap !== undefined ? `HCP ${handicap}` : 'Set HCP'}</Text>
            </TouchableOpacity>
            {/* Handicap strokes this player gets on this hole */}
            {strokes > 0 && <Text style={styles.strokes}>{plural(strokes, 'stroke')}</Text>}
          </View>
          {locked
            ? <ScoreSlot hole={hole} score={score} pickedUp={pickedUp} />
            : <ScoreStepper {...entry} onChange={value => setScore(playerId, value)} />}
        </View>
        {isOpen && <QuickScores {...entry} onPick={value => setScoreAndClose(playerId, value)} onClear={() => setScore(playerId, null)} />}
      </View>
    );
  };

  const modes: { key: Mode; label: string }[] = [
    { key: 'hole', label: 'Hole' },
    { key: 'round', label: 'Whole round' },
    ...(scorecard.sideGame ? [{ key: 'sideGame' as Mode, label: 'Side game' }] : []),
  ];
  const facts: [string, any][] = [['PAR', hole.par || '–'], ...(hole.handicap ? [['SI', hole.handicap] as [string, any]] : []), ...(yards ? [['YDS', yards] as [string, any]] : [])];
  const holeDone = scoredCount === playerIds.length;

  const submittedBanner = submitted && (
    <View style={styles.submittedBanner}>
      <Icon name="check-circle" size={20} color={colors.brassLight} />
      <View style={{ flex: 1 }}>
        <Text style={styles.submittedTitle}>Scorecard submitted</Text>
        <Text style={styles.submittedSub}>Scores are locked.{canEditGroup ? ' Re-open it below to change them.' : ''}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.header, stripes]}>
          <View style={styles.headerTop}>
            <HeaderButton icon="chevron-left" onPress={() => navigation.goBack()} accessibilityLabel="Back" />
            <View style={styles.headerCourse}>
              <Text style={styles.headerCourseName} numberOfLines={1}>{course.name}</Text>
              <Text style={styles.headerCourseSub} numberOfLines={1}>{tournament.name}{tee?.name ? ` · ${tee.name} tees` : ''}</Text>
            </View>
            <HeaderButton
              icon="bar-chart-2"
              onPress={() => navigation.navigate('RoundLeaderboard', { tournamentId, courseId: course.id })}
              accessibilityLabel="Round leaderboard"
            />
          </View>
          <View style={styles.holeHero}>
            {mode === 'hole' ? (
              <>
                <View style={styles.holeTitle}>
                  <Text style={styles.holeBig} accessibilityRole="header">Hole {holeNumber}</Text>
                  <Text style={styles.holeOf}>of {holes.length}</Text>
                </View>
                <View style={styles.holeFacts}>
                  {facts.map(([label, value]) => (
                    <View key={label} style={styles.holeFact}>
                      <Text style={styles.holeFactLabel}>{label}</Text>
                      <Text style={styles.holeFactValue}>{value}</Text>
                    </View>
                  ))}
                </View>
              </>
            ) : <Text style={styles.holeBig} accessibilityRole="header">{mode === 'round' ? 'Whole round' : 'Side game'}</Text>}
          </View>
        </View>

        <View style={styles.toolbar}>
          <Segment style={{ flex: 1 }} options={modes} value={mode} onChange={setMode} />
          {canEditGroup && (
            <TouchableOpacity style={styles.editGroupBtn} onPress={() => setIsEditing(true)} accessibilityRole="button" accessibilityLabel="Edit group and side game" activeOpacity={0.7}>
              <Icon name="users" size={16} color={colors.brass} />
              <Text style={styles.editGroupText}>Edit</Text>
            </TouchableOpacity>
          )}
        </View>

        {mode === 'hole' && (
          <>
            <ScrollView ref={holeStrip} onLayout={showCurrentHole} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.holeStrip}>
              {holes.map((h, i) => {
                const number = holeNumberOf(h, i);
                const done = playerIds.every(id => isScored(scores[id][number]));
                return (
                  <TouchableOpacity
                    key={i}
                    onPress={() => goToHole(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`Hole ${number}${done ? ', scored' : ''}`}
                    style={[styles.holeDot, done && styles.holeDotDone, i === holeIndex && styles.holeDotCurrent]}
                  >
                    <Text style={[styles.holeDotText, done && i !== holeIndex && styles.holeDotTextDone, i === holeIndex && styles.holeDotTextCurrent]}>{number}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {submittedBanner}
            {!locked && !openPlayerId && <Text style={styles.tapHint}>Tap a name for quick scores · hold + to pick up</Text>}
            <View style={styles.players}>
              {playerIds.map(renderPlayer)}
            </View>
          </>
        )}

        {mode === 'round' && (
          <View style={styles.roundWrap}>
            {submittedBanner}
            <RoundCard holes={holes} rows={playerIds.map(id => ({ id, name: nameOf(id), scores: scores[id] }))} currentHoleIndex={holeIndex} onHolePress={goToHole} />
            <Text style={styles.roundHint}>Tap a hole number to go to that hole.</Text>
          </View>
        )}

        {mode === 'sideGame' && scorecard.sideGame && (
          <SideGameView holes={holes} playerIds={playerIds} nameOf={nameOf} scores={scores} handicaps={handicaps} sideGame={scorecard.sideGame} />
        )}

        {mode !== 'sideGame' && canEditGroup && (
          <View style={styles.submitSection}>
            {submitted
              ? <Button variant="secondary" label={isSubmitting ? 'Re-opening...' : 'Re-open to edit scores'} onPress={reopen} disabled={isSubmitting} />
              : <Button variant="secondary" label={isSubmitting ? 'Checking...' : 'Submit scorecard'} onPress={submit} disabled={isSubmitting} />}
            {!!submitError && <Text style={styles.errorNote}>{submitError}</Text>}
          </View>
        )}
      </ScrollView>

      {/* Hole navigation, kept at the bottom of the screen within thumb reach */}
      {mode === 'hole' && (
        <View style={styles.bottomBar}>
          <Button variant="secondary" label="‹ Prev" onPress={() => goToHole(holeIndex - 1)} disabled={holeIndex === 0} style={styles.navBtn} />
          <Text style={styles.bottomInfo}>{scoredCount} of {playerIds.length} scored</Text>
          <Button
            label={isLastHole ? 'Last hole' : `Hole ${holeNumberOf(holes[holeIndex + 1], holeIndex + 1)} ›`}
            onPress={() => goToHole(holeIndex + 1)}
            disabled={isLastHole}
            style={[styles.navBtn, holeDone && !isLastHole && styles.navBtnReady]}
          />
        </View>
      )}

      {handicapPlayerId && (
        <HandicapDialog
          playerName={nameOf(handicapPlayerId)}
          handicap={handicaps[handicapPlayerId]}
          onSave={value => saveHandicap(targetFor(handicapPlayerId), value)}
          onClose={() => setHandicapPlayerId(null)}
        />
      )}
      {isEditing && (
        <GroupEditor
          sheet
          title="Edit group"
          subtitle="Removing someone keeps the scores they've entered."
          saveLabel="Save"
          players={tournament.players}
          userId={user?.id}
          initial={{ playerIds: playerIds.filter(id => !isGuest(id)), guestPlayers: scorecard.guestPlayers || [], sideGame: scorecard.sideGame }}
          onSave={saveGroup}
          onClose={() => setIsEditing(false)}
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
  content: {
    paddingBottom: 24,
  },
  loading: {
    marginTop: 26,
    fontSize: 13,
    color: colors.muted,
  },
  header: {
    backgroundColor: colors.green,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerCourse: {
    flex: 1,
    alignItems: 'center',
  },
  headerCourseName: {
    color: colors.cream,
    fontSize: 15,
    fontWeight: '600',
  },
  headerCourseSub: {
    color: colors.creamMuted,
    fontSize: 12,
    marginTop: 2,
  },
  holeHero: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    paddingTop: 16,
  },
  holeTitle: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
  },
  holeBig: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 46,
    fontWeight: '600',
    lineHeight: 50,
  },
  holeOf: {
    color: colors.creamMuted,
    fontSize: 13,
  },
  holeFacts: {
    flexDirection: 'row',
    gap: 16,
    paddingBottom: 4,
  },
  holeFact: {
    alignItems: 'center',
  },
  holeFactLabel: {
    fontSize: 10,
    letterSpacing: 1.8,
    color: colors.brassLight,
    fontWeight: '600',
  },
  holeFactValue: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 24,
    fontWeight: '600',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  editGroupBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
  },
  editGroupText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
  },
  holeStrip: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  holeDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeDotDone: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  holeDotCurrent: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.brass,
  },
  holeDotText: {
    fontSize: 13,
    color: colors.muted,
    fontWeight: '500',
  },
  holeDotTextDone: {
    color: colors.cream,
  },
  holeDotTextCurrent: {
    color: colors.ink,
    fontWeight: '700',
  },
  tapHint: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: 8,
  },
  players: {
    paddingHorizontal: 12,
    gap: 10,
  },
  playerRow: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 12,
  },
  playerRowActive: {
    borderWidth: 2,
    borderColor: colors.brass,
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
    ...shadow,
  },
  playerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playerInfo: {
    flex: 1,
    minHeight: 44,
    justifyContent: 'center',
  },
  playerName: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '600',
    color: colors.ink,
  },
  playerMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  hcpBlock: {
    alignItems: 'center',
    gap: 2,
  },
  strokes: {
    color: colors.brass,
    fontSize: 11,
    fontWeight: '600',
  },
  unsavedNote: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.danger,
    marginTop: 2,
  },
  hcpChip: {
    minHeight: 32,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.greenSoft,
    justifyContent: 'center',
  },
  hcpChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.green,
  },
  submittedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.green,
    marginHorizontal: 12,
    marginBottom: 10,
    borderRadius: radius.md,
    padding: 14,
  },
  submittedTitle: {
    color: colors.cream,
    fontSize: 15,
    fontWeight: '600',
  },
  submittedSub: {
    color: colors.creamMuted,
    fontSize: 12,
    marginTop: 2,
  },
  roundWrap: {
    padding: 12,
  },
  roundHint: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
  },
  submitSection: {
    padding: 16,
    paddingTop: 18,
  },
  errorNote: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 10,
  },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    // Clear of the home bar when it's opened from an iPhone's home screen
    paddingBottom: Platform.select({ web: 'max(16px, env(safe-area-inset-bottom))' as any, default: 16 }),
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  navBtn: {
    minHeight: 50,
    minWidth: 104,
    paddingHorizontal: 20,
  },
  navBtnReady: {
    backgroundColor: colors.brass,
  },
  bottomInfo: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    color: colors.muted,
  },
});
