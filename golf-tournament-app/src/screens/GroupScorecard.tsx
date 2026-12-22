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
import { Button, ClubHeader, ErrorBox, ErrorText, HeaderButton, Icon, Segment } from '../components/ui';
import { confirmAction, showAlert } from '../utils/notify';
import { formatOf, formatToPar, holeNumberOf, HoleScores, isScored, roundStats, RoundStats, strokesReceived } from '../utils/scoring';
import { missingHoles, plural, teeOf, yardsOf } from '../utils/courses';
import { colors, radius } from '../theme';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type Mode = 'hole' | 'round' | 'sideGame';

// Everyone's scores on a scorecard, by player
// Width of a hole number in the row at the top, with its gap
const HOLE_STEP = 42;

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
  const showCurrentHole = () => holeStrip.current?.scrollTo({ x: Math.max(0, (holeIndex - 3.5) * HOLE_STEP), animated: false });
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

  const renderPlayer = (playerId: string, index: number) => {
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
      <View key={playerId} style={[styles.player, index === playerIds.length - 1 && { borderBottomWidth: 0 }, isOpen && styles.playerOpen]}>
        <View style={styles.playerTop}>
          <TouchableOpacity
            style={styles.playerInfo}
            onPress={() => setOpenPlayerId(isOpen ? null : playerId)}
            disabled={locked}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`${name}, quick scores`}
          >
            <Text style={styles.playerName} numberOfLines={2}>{name}{isGuest(playerId) ? ' (guest)' : ''}</Text>
            <Text style={styles.playerMeta} numberOfLines={1}>{runningTotal(roundStats(holes, scores[playerId], handicap))}</Text>
            {hasUnsaved && <Text style={styles.unsaved}>Not sent yet</Text>}
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.handicap}
            onPress={() => setHandicapPlayerId(playerId)}
            disabled={locked}
            accessibilityRole="button"
            accessibilityLabel={`Course handicap for ${name}`}
          >
            <Text style={[styles.handicapText, !locked && { textDecorationLine: 'underline' }]}>{handicap !== undefined ? `Hcp ${handicap}` : 'Set hcp'}</Text>
            {/* Handicap strokes this player gets on this hole */}
            {strokes > 0 && <Text style={styles.strokes}>{plural(strokes, 'stroke')}</Text>}
          </TouchableOpacity>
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
  const facts: [string, any][] = [['Par', hole.par || '–'], ['SI', hole.handicap || '–'], ...(yards ? [['Yards', yards] as [string, any]] : [])];

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ClubHeader
        onBack={() => navigation.goBack()}
        title={course.name}
        meta={`${tournament.name}${tee?.name ? `, ${tee.name} tees` : ''}`}
        right={(
          <HeaderButton
            icon="bar-chart-2"
            onPress={() => navigation.navigate('RoundLeaderboard', { tournamentId, courseId: course.id })}
            accessibilityLabel="Round leaderboard"
          />
        )}
      />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.toolbar}>
          <Segment style={{ flex: 1 }} options={modes} value={mode} onChange={setMode} />
          {canEditGroup && (
            <TouchableOpacity style={styles.editGroup} onPress={() => setIsEditing(true)} accessibilityRole="button" accessibilityLabel="Edit group and side game" activeOpacity={0.7}>
              <Icon name="users" size={18} color={colors.green} />
            </TouchableOpacity>
          )}
        </View>

        {submitted && mode !== 'sideGame' && (
          <View style={styles.submitted}>
            <Icon name="lock" size={16} color={colors.green} />
            <Text style={styles.submittedText}>Submitted. Scores are locked{canEditGroup ? ' until the card is re-opened' : ''}.</Text>
          </View>
        )}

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
                    style={[styles.holeTab, done && styles.holeTabDone, i === holeIndex && styles.holeTabCurrent]}
                  >
                    <Text style={[styles.holeTabText, (done || i === holeIndex) && { color: colors.ink }]}>{number}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={styles.card}>
              <View style={styles.holeHead}>
                <Text style={styles.holeTitle}>Hole {holeNumber}</Text>
                <View style={styles.facts}>
                  {facts.map(([label, value]) => (
                    <View key={label} style={styles.fact}>
                      <Text style={styles.factLabel}>{label}</Text>
                      <Text style={styles.factValue}>{value}</Text>
                    </View>
                  ))}
                </View>
              </View>
              {playerIds.map(renderPlayer)}
            </View>
            {!locked && !openPlayerId && <Text style={styles.hint}>Tap a name for quick scores. Hold + to pick up.</Text>}
          </>
        )}

        {mode === 'round' && (
          <View style={{ padding: 12 }}>
            <RoundCard holes={holes} rows={playerIds.map(id => ({ id, name: nameOf(id), scores: scores[id] }))} currentHoleIndex={holeIndex} onHolePress={goToHole} />
            <Text style={styles.hint}>Tap a hole number to go to that hole.</Text>
          </View>
        )}

        {mode === 'sideGame' && scorecard.sideGame && (
          <SideGameView holes={holes} playerIds={playerIds} nameOf={nameOf} scores={scores} handicaps={handicaps} sideGame={scorecard.sideGame} />
        )}

        {mode !== 'sideGame' && canEditGroup && (
          <View style={styles.submitArea}>
            {submitted
              ? <Button variant="secondary" label={isSubmitting ? 'Re-opening...' : 'Re-open scorecard'} onPress={reopen} disabled={isSubmitting} />
              : <Button variant="secondary" label={isSubmitting ? 'Checking...' : 'Submit scorecard'} onPress={submit} disabled={isSubmitting} />}
            <ErrorText>{submitError}</ErrorText>
          </View>
        )}
      </ScrollView>

      {/* Hole navigation, kept at the bottom of the screen within thumb reach */}
      {mode === 'hole' && (
        <View style={styles.bottomBar}>
          <Button variant="secondary" icon="chevron-left" label="Back" onPress={() => goToHole(holeIndex - 1)} disabled={holeIndex === 0} style={styles.navButton} />
          <Text style={styles.bottomInfo}>{scoredCount} of {playerIds.length} scored</Text>
          <Button
            label={isLastHole ? 'Last hole' : `Hole ${holeNumberOf(holes[holeIndex + 1], holeIndex + 1)}`}
            onPress={() => goToHole(holeIndex + 1)}
            disabled={isLastHole}
            style={styles.navButton}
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
          title="Edit group"
          subtitle="Scores stay with a player who's taken off the card."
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
    marginTop: 24,
    fontSize: 15,
    color: colors.muted,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  editGroup: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
  },
  submitted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginTop: 12,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.greenSoft,
  },
  submittedText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
  },

  // Hole tabs, like the boxes along the top of a scorecard
  holeStrip: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 4,
  },
  holeTab: {
    width: 38,
    height: 40,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holeTabDone: {
    backgroundColor: colors.surface,
    borderColor: colors.borderStrong,
  },
  holeTabCurrent: {
    backgroundColor: colors.surface,
    borderColor: colors.brass,
    borderWidth: 2,
  },
  holeTabText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.placeholder,
  },

  // The hole
  card: {
    marginHorizontal: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  holeHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.surfaceSunk,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  holeTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.ink,
  },
  facts: {
    flexDirection: 'row',
    gap: 18,
  },
  fact: {
    alignItems: 'flex-end',
  },
  factLabel: {
    fontSize: 12,
    color: colors.muted,
  },
  factValue: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  player: {
    paddingVertical: 10,
    paddingLeft: 14,
    paddingRight: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  playerOpen: {
    backgroundColor: colors.brassSoft,
  },
  playerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playerInfo: {
    flex: 1,
    minHeight: 46,
    justifyContent: 'center',
  },
  playerName: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
    color: colors.ink,
  },
  playerMeta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  unsaved: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
    marginTop: 2,
  },
  handicap: {
    minHeight: 44,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  handicapText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  strokes: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.brass,
    marginTop: 2,
  },
  hint: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 12,
  },
  submitArea: {
    paddingHorizontal: 12,
    paddingTop: 20,
  },

  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 10,
    // Clear of the home bar when it's opened from an iPhone's home screen
    paddingBottom: Platform.select({ web: 'max(14px, env(safe-area-inset-bottom))' as any, default: 14 }),
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  navButton: {
    minWidth: 108,
  },
  bottomInfo: {
    flex: 1,
    textAlign: 'center',
    fontSize: 14,
    color: colors.muted,
  },
});
