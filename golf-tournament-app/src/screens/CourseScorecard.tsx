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
import { colors, radius } from '../theme';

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
  const playerName = isMine ? 'you' : viewingPlayer?.username || 'Player';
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
              <Text style={styles.holePar}>Par {hole.par || '–'}{yards ? `, ${yards} yds` : ''}</Text>
              <Text style={styles.holeMeta}>
                SI {hole.handicap || '–'}{strokes > 0 ? <Text style={styles.strokes}>{`   ${plural(strokes, 'stroke')}`}</Text> : null}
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

  const nines = [{ title: holes.length > 9 ? 'Front nine' : 'Holes', start: 0 }, ...(holes.length > 9 ? [{ title: 'Back nine', start: 9 }] : [])];

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ClubHeader
        onBack={() => navigation.goBack()}
        title={course.name}
        meta={`${isMine ? 'Your card' : `${viewingPlayer?.username}'s card`}${tee?.name ? `, ${tee.name} tees` : ''}`}
      />
      <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 32 }}>
        <View style={styles.summary}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Score</Text>
            <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? round.gross : '–'}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>To par</Text>
            <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? formatToPar(round.toPar) : '–'}</Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Points</Text>
            <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? round.points : '–'}</Text>
          </View>
          <TouchableOpacity
            style={styles.summaryItem}
            onPress={() => setEditingHandicap(true)}
            disabled={!canScore}
            accessibilityRole="button"
            accessibilityLabel="Change course handicap"
          >
            <Text style={styles.summaryLabel}>Handicap</Text>
            <Text style={[styles.summaryValue, canScore && { textDecorationLine: 'underline' }]}>{handicap ?? (canScore ? 'Set' : '–')}</Text>
          </TouchableOpacity>
        </View>

        {isMine && (isSubmitted || isEnded) && (
          <View style={styles.locked}>
            <Icon name="lock" size={16} color={colors.green} />
            <Text style={styles.lockedText}>
              {isEnded ? 'The tournament has finished, so scores are locked.' : "Your group's scorecard has been submitted. Re-open it from the course to change a score."}
            </Text>
          </View>
        )}

        <Segment<CardView>
          style={{ marginTop: 12 }}
          options={[{ key: 'detail', label: 'Hole by hole' }, { key: 'simple', label: 'Whole round' }]}
          value={view}
          onChange={next => { setView(next); writeStored(VIEW_KEY, next); }}
        />

        {view === 'simple' ? (
          <View style={{ marginTop: 12 }}>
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
                  {partScores.holesPlayed > 0 ? `${partScores.gross} (${formatToPar(partScores.toPar)}), ${plural(partScores.points, 'pt')}` : `Par ${part.reduce((sum, hole) => sum + (hole.par || 0), 0)}`}
                </Text>
              </View>
              {part.map((hole, i) => renderHole(hole, nine.start + i, i === part.length - 1))}
            </View>
          );
        })}
        {canScore && view === 'detail' && <Text style={styles.hint}>Tap a hole for quick scores. Hold + to pick up. Points are on the right.</Text>}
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
    marginTop: 24,
    fontSize: 15,
    color: colors.muted,
  },
  summary: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
  },
  summaryItem: {
    flex: 1,
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 13,
    color: colors.muted,
  },
  summaryValue: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: colors.ink,
    marginTop: 2,
  },
  locked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    padding: 12,
    borderRadius: radius.control,
    backgroundColor: colors.greenSoft,
  },
  lockedText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
  },
  nine: {
    marginTop: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  nineHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    minHeight: 42,
    backgroundColor: colors.surfaceSunk,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  nineTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
  },
  nineTotal: {
    fontSize: 14,
    color: colors.muted,
  },
  hole: {
    paddingVertical: 6,
    paddingLeft: 14,
    paddingRight: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  holeOpen: {
    backgroundColor: colors.brassSoft,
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
    gap: 8,
    minHeight: 48,
  },
  holeNumber: {
    width: 26,
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
  },
  holePar: {
    fontSize: 15,
    color: colors.ink,
  },
  holeMeta: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 1,
  },
  strokes: {
    fontWeight: '600',
    color: colors.brass,
  },
  points: {
    width: 24,
    textAlign: 'right',
    fontSize: 16,
    fontWeight: '700',
    color: colors.ink,
  },
  hint: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 12,
  },
});
