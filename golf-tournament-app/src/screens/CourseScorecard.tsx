import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import Text from '../components/Text';
import { AppNavigation, AppRoute } from '../navigation/types';
import { isGuest, saveHandicap, saveScore, useTournament } from '../services/tournamentStore';
import { readStored, writeStored } from '../services/deviceStorage';
import SaveStatusBanner from '../components/SaveStatusBanner';
import RoundCard from '../components/RoundCard';
import { HandicapDialog, QuickScores, ScoreSlot, ScoreStepper } from '../components/ScoreEntry';
import { ClubHeader, ErrorBox, Icon, Segment } from '../components/ui';
import { stablefordPoints, roundStats, formatToPar, holeNumberOf, HoleScores, isScored, strokesReceived } from '../utils/scoring';
import { plural, teeOf, yardsOf } from '../utils/courses';
import { colors, fonts, radius, shadow } from '../theme';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type CardView = 'detail' | 'simple';

// Which layout the card opens in, remembered on this device
const VIEW_KEY = 'golf_card_view';

// One player's card for a course: your own to fill in, or someone else's to look at
export default function CourseScorecard({ navigation, route, user, sessionToken = '' }: Props) {
  const { tournamentId, viewingPlayer } = route.params;
  // Older history entries hold the whole course rather than its id
  const courseId = route.params.courseId || route.params.course?.id;
  const { tournament, isLoading, error, refresh } = useTournament(tournamentId, sessionToken);
  const [view, setView] = useState<CardView>(() => (readStored<CardView>(VIEW_KEY, 'detail') === 'simple' ? 'simple' : 'detail'));
  const [openHole, setOpenHole] = useState<number | null>(null);
  const [pickups, setPickups] = useState<{ [hole: number]: boolean }>({});
  const [editingHandicap, setEditingHandicap] = useState(false);

  const course = (tournament?.courses || []).find((c: any) => c.id === courseId);
  if (!tournament || !course) {
    const message = tournament ? 'This course has been removed from the tournament.' : isLoading ? '' : error?.message || 'Could not load the card.';
    return (
      <View style={styles.container}>
        <ClubHeader onBack={() => navigation.goBack()} title="Scorecard" />
        <View style={{ paddingHorizontal: 16 }}>
          {message ? <ErrorBox message={message} onRetry={tournament ? undefined : refresh} /> : <Text style={styles.loading}>Loading...</Text>}
        </View>
      </View>
    );
  }

  const playerId: string = viewingPlayer?.id || user?.id;
  const isMine = playerId === user?.id;
  const cards = (tournament.scorecards || []).filter((sc: any) => sc.courseId === course.id && sc.playerIds.includes(playerId));
  // A guest's scores are kept on their scorecard
  const guestCard = isGuest(playerId) ? cards[0] : null;
  const scores: HoleScores = (isGuest(playerId) ? guestCard?.guestScores?.[playerId] : tournament.scores?.[playerId]?.[course.id]) || {};
  const savedHandicap: number | undefined = isGuest(playerId) ? guestCard?.guestHandicaps?.[playerId] : tournament.handicaps?.[playerId]?.[course.id];
  // With none set yet, your handicap index is the starting point (the server sets the same with your first score)
  const handicap = savedHandicap ?? (isMine && typeof user?.handicapIndex === 'number' ? Math.min(54, Math.max(0, Math.round(user.handicapIndex))) : undefined);

  const isSubmitted = cards.length > 0 && cards.every((sc: any) => sc.submitted);
  const isEnded = tournament.status === 'completed' && tournament.createdBy !== user?.id;
  const canScore = isMine && !isSubmitted && !isEnded;

  const holes: any[] = course.holes || [];
  const tee = teeOf(tournament, course);
  const round = roundStats(holes, scores, handicap);
  const playerName = isMine ? 'You' : viewingPlayer?.username || 'Player';
  const target = { tournamentId, courseId: course.id, playerId, sessionToken };

  const setScore = (number: number, score: number | null, pickedUp = false) => {
    setPickups(prev => ({ ...prev, [number]: pickedUp }));
    saveScore(target, number, score);
  };
  const setScoreAndClose = (number: number, score: number, pickedUp = false) => {
    setScore(number, score, pickedUp);
    setOpenHole(null);
  };

  const renderHole = (hole: any, index: number, isLast: boolean) => {
    const number = holeNumberOf(hole, index);
    const raw = scores[number];
    const score = isScored(raw) ? raw : undefined;
    const pickedUp = score !== undefined && !!pickups[number];
    const yards = yardsOf(hole, index, tee);
    const strokes = strokesReceived(handicap, hole.handicap);
    const isOpen = canScore && openHole === number;
    const entry = { hole, score, pickedUp, handicap: handicap ?? 0, playerName: `hole ${number}`, onPickUp: (value: number) => setScoreAndClose(number, value, true) };
    return (
      <View key={number} style={[styles.hole, isLast && { borderBottomWidth: 0 }, isOpen && styles.holeOpen]}>
        <View style={styles.holeRow}>
          <TouchableOpacity
            style={styles.holeInfo}
            onPress={() => setOpenHole(isOpen ? null : number)}
            disabled={!canScore}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Hole ${number}, quick scores`}
          >
            <Text style={styles.holeNumber}>{number}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.holePar}>Par {hole.par || '–'}{yards ? ` · ${yards} yds` : ''}</Text>
              <Text style={styles.holeMeta}>
                SI {hole.handicap || '–'}{strokes > 0 ? <Text style={styles.strokes}>{` · ${plural(strokes, 'stroke')}`}</Text> : null}
              </Text>
            </View>
          </TouchableOpacity>
          {canScore ? <ScoreStepper {...entry} onChange={value => setScore(number, value)} /> : <ScoreSlot hole={hole} score={score} pickedUp={pickedUp} />}
          <Text style={[styles.points, score === undefined && { color: colors.placeholder }]}>
            {score === undefined ? '–' : stablefordPoints(score, hole.par, hole.handicap, handicap)}
          </Text>
        </View>
        {isOpen && <QuickScores {...entry} onPick={value => setScoreAndClose(number, value)} onClear={() => setScore(number, null)} />}
      </View>
    );
  };

  const nines = [{ title: holes.length > 9 ? 'Front 9' : 'Holes', start: 0 }, ...(holes.length > 9 ? [{ title: 'Back 9', start: 9 }] : [])];

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <ClubHeader
          onBack={() => navigation.goBack()}
          eyebrow={tournament.name}
          title={course.name}
          meta={`${isMine ? 'Your card' : `${viewingPlayer?.username}'s card`}${tee?.name ? ` · ${tee.name} tees` : ''}`}
        />
        <View style={styles.summary}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>PAR</Text>
            <Text style={styles.summaryValue}>{course.totalPar}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>SCORE</Text>
            <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? round.gross : '-'}</Text>
            {round.holesPlayed > 0 && <Text style={styles.summaryNote}>{formatToPar(round.toPar)}{round.complete ? '' : ` thru ${round.holesPlayed}`}</Text>}
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>POINTS</Text>
            <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? round.points : '-'}</Text>
          </View>
          <TouchableOpacity
            style={styles.summaryItem}
            onPress={() => setEditingHandicap(true)}
            disabled={!canScore}
            accessibilityRole="button"
            accessibilityLabel="Change course handicap"
          >
            <Text style={styles.summaryLabel}>HCP</Text>
            <Text style={[styles.summaryValue, canScore && styles.handicapBox]}>{handicap ?? (canScore ? 'Set' : '-')}</Text>
          </TouchableOpacity>
        </View>

        {isMine && (isSubmitted || isEnded) && (
          <View style={styles.locked}>
            <Icon name="lock" size={18} color={colors.brassLight} />
            <Text style={styles.lockedText}>
              {isEnded ? 'The tournament has finished, so scores are locked.' : "Your group's scorecard has been submitted. Re-open it from the course to change a score."}
            </Text>
          </View>
        )}

        <Segment<CardView>
          style={{ marginHorizontal: 16, marginTop: 14 }}
          options={[{ key: 'detail', label: 'Hole by hole' }, { key: 'simple', label: 'Whole round' }]}
          value={view}
          onChange={next => { setView(next); writeStored(VIEW_KEY, next); }}
        />

        {view === 'simple' ? (
          <View style={styles.roundWrap}>
            <RoundCard holes={holes} rows={[{ id: playerId, name: isMine ? 'You' : viewingPlayer?.username || 'Score', scores }]} />
          </View>
        ) : nines.map(nine => {
          const part = nine.start === 0 && holes.length > 9 ? holes.slice(0, 9) : holes.slice(nine.start);
          const partScores = roundStats(part.map((hole, i) => ({ ...hole, number: holeNumberOf(hole, nine.start + i) })), scores, handicap);
          return (
            <View key={nine.title} style={styles.nine}>
              <View style={styles.nineHead}>
                <Text style={styles.nineTitle}>{nine.title}</Text>
                <Text style={styles.nineTotal}>
                  {partScores.holesPlayed > 0 ? `${partScores.gross} (${formatToPar(partScores.toPar)}) · ${plural(partScores.points, 'pt')}` : `Par ${part.reduce((sum, hole) => sum + (hole.par || 0), 0)}`}
                </Text>
              </View>
              <View style={styles.nineCard}>
                {part.map((hole, i) => renderHole(hole, nine.start + i, i === part.length - 1))}
              </View>
            </View>
          );
        })}
        {canScore && view === 'detail' && <Text style={styles.hint}>Tap a hole for quick scores · hold + to pick up · points on the right</Text>}
      </ScrollView>

      {editingHandicap && (
        <HandicapDialog playerName={playerName} handicap={handicap} onSave={value => saveHandicap(target, value)} onClose={() => setEditingHandicap(false)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
  },
  loading: {
    marginTop: 26,
    fontSize: 13,
    color: colors.muted,
  },
  summary: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    paddingVertical: 14,
    paddingHorizontal: 8,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 10,
    letterSpacing: 1.8,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 4,
  },
  summaryValue: {
    fontFamily: fonts.display,
    fontSize: 28,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 32,
  },
  summaryNote: {
    fontSize: 12,
    color: colors.muted,
  },
  handicapBox: {
    minWidth: 56,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    backgroundColor: colors.ground,
    textAlign: 'center',
    fontSize: 24,
  },
  locked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginTop: 14,
    padding: 14,
    borderRadius: radius.md,
    backgroundColor: colors.green,
  },
  lockedText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: colors.cream,
  },
  roundWrap: {
    padding: 12,
    paddingTop: 14,
  },
  nine: {
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  nineHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  nineTitle: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    textTransform: 'uppercase',
    color: colors.muted,
  },
  nineTotal: {
    fontSize: 13,
    color: colors.muted,
  },
  nineCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
  },
  hole: {
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  holeOpen: {
    marginVertical: 6,
    marginHorizontal: -6,
    paddingHorizontal: 8,
    borderWidth: 2,
    borderBottomWidth: 2,
    borderColor: colors.brass,
    borderBottomColor: colors.brass,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadow,
  },
  holeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  holeInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
  },
  holeNumber: {
    width: 26,
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.green,
  },
  holePar: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.ink,
  },
  holeMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  strokes: {
    fontWeight: '600',
    color: colors.brass,
  },
  points: {
    width: 22,
    textAlign: 'right',
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.brass,
  },
  hint: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 14,
  },
});
