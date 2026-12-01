import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, TextInput } from 'react-native';
import Text from '../components/Text';
import { AppNavigation, AppRoute } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { queueSave, pendingValue, useOutbox } from '../services/scoreOutbox';
import SaveStatusBanner from '../components/SaveStatusBanner';
import ScoreMark from '../components/ScoreMark';
import RoundCard from '../components/RoundCard';
import { ClubHeader } from '../components/ui';
import { showAlert } from '../utils/notify';
import { stablefordPoints, roundStats, scoreLook, formatToPar } from '../utils/scoring';
import { colors, fonts, radius } from '../theme';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type Hole = {
  number: number;
  par: number;
  handicap: number;
  yardage?: { [key: string]: number };
};

// Which layout the scorecard opens in, remembered on this device
const VIEW_KEY = 'golf_card_view';
const savedView = (): 'detail' | 'simple' => {
  try {
    return localStorage.getItem(VIEW_KEY) === 'simple' ? 'simple' : 'detail';
  } catch (_) {
    return 'detail';
  }
};

export default function CourseScorecard({ navigation, route, user, sessionToken }: Props) {
  const { course, tournamentId, tournamentName, selectedTeeIndex = 0, viewingPlayer, preloadedScores, preloadedHandicap } = route.params;

  // Determine which player's scorecard we're viewing
  const currentPlayer = viewingPlayer || user;
  const isViewingOwnScorecard = !viewingPlayer || viewingPlayer.id === user?.id;
  const [scores, setScores] = useState<{ [key: number]: number }>({});
  const [courseHandicap, setCourseHandicap] = useState<string>('');
  const [view, setView] = useState<'detail' | 'simple'>(savedView);
  const outbox = useOutbox();

  // Load existing scores on component mount
  useEffect(() => {
    if (course) loadScores();
  }, []);

  // The server refused a save (e.g. the tournament ended), so show what it actually has
  useEffect(() => {
    if (course && outbox.rejection) loadScores();
  }, [outbox.rejection]);

  if (!course) {
    return (
      <View style={styles.container}>
        <ClubHeader onBack={() => navigation.goBack()} title="Course not found" />
      </View>
    );
  }

  const tee = course.tees?.[selectedTeeIndex] || course.tees?.[0];

  const switchView = (next: 'detail' | 'simple') => {
    setView(next);
    try { localStorage.setItem(VIEW_KEY, next); } catch (_) {}
  };

  // Outbox key for this player's hole (or handicap), shared with GroupScorecard
  const keyFor = (holeNumber?: number) => `score|${tournamentId}|${course.id}|${currentPlayer?.id}|${holeNumber ?? 'hcp'}`;

  const loadScores = async () => {
    // Use pre-loaded scores (e.g. for guest players whose scores live on the scorecard)
    if (preloadedScores !== undefined) {
      setScores(preloadedScores);
      if (preloadedHandicap !== undefined) setCourseHandicap(String(preloadedHandicap));
      return;
    }

    if (!tournamentId || !currentPlayer || !sessionToken) return;

    try {
      const response = await fetch(API_ENDPOINTS.tournamentDetail(tournamentId), {
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
        },
      });

      const data = await response.json();

      if (data.success) {
        const playerScores = { ...(data.tournament.scores?.[currentPlayer.id]?.[course.id] || {}) };
        // Keep this device's changes that haven't reached the server yet
        (course.holes || []).forEach((hole: Hole, i: number) => {
          const holeNumber = hole.number || (i + 1);
          const pending = pendingValue(keyFor(holeNumber));
          if (pending === undefined) return;
          if (pending.score === null) delete playerScores[holeNumber];
          else playerScores[holeNumber] = pending.score;
        });
        setScores(playerScores);

        // Course handicap; on your own card with none set yet, your handicap index is the starting point
        // (the server sets the same when your first score here is saved)
        const playerCourseHandicap = pendingValue(keyFor())?.courseHandicap ?? data.tournament.handicaps?.[currentPlayer.id]?.[course.id];
        if (playerCourseHandicap !== undefined) {
          setCourseHandicap(playerCourseHandicap.toString());
        } else if (isViewingOwnScorecard && typeof user?.handicapIndex === 'number') {
          setCourseHandicap(String(Math.min(54, Math.max(0, Math.round(user.handicapIndex)))));
        }
      }
    } catch (error) {
      console.error('Error loading scores:', error);
    }
  };

  // Shows the score straight away; the outbox gets it to the server (retrying if the signal drops).
  // A null score clears the hole.
  const saveScore = (holeNumber: number, score: number | null) => {
    if (!tournamentId || !user || !sessionToken) {
      showAlert('Not signed in', 'Sign in again to save scores.');
      return;
    }

    setScores(prev => {
      const next = { ...prev };
      if (score === null) delete next[holeNumber];
      else next[holeNumber] = score;
      return next;
    });
    queueSave(keyFor(holeNumber), API_ENDPOINTS.saveScore(tournamentId, course.id, holeNumber), { score }, sessionToken);
  };

  const saveCourseHandicap = (handicap: number) => {
    if (!tournamentId || !user || !sessionToken) {
      return;
    }
    queueSave(keyFor(), API_ENDPOINTS.saveHandicap(tournamentId, course.id), { courseHandicap: handicap }, sessionToken);
  };

  const handleScoreChange = (holeNumber: number, scoreText: string) => {
    const score = parseInt(scoreText);
    if (!isNaN(score) && score >= 1 && score <= 20) {
      saveScore(holeNumber, score);
    } else if (scoreText === '') {
      saveScore(holeNumber, null);
    }
  };

  const handleHandicapChange = (handicapText: string) => {
    setCourseHandicap(handicapText);

    const handicap = parseInt(handicapText);
    if (!isNaN(handicap) && handicap >= 0 && handicap <= 54) {
      saveCourseHandicap(handicap);
    }
  };

  // A handicap that hasn't been entered counts as 0, as on the leaderboards
  const handicapValue = parseInt(courseHandicap) || 0;
  const round = roundStats(course.holes || [], scores, handicapValue);

  const renderHoles = (holes: Hole[], startIndex: number = 0) => {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={true} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={styles.holesContainer}>
          {holes.map((hole, index) => {
            const holeNumber = hole.number || (startIndex + index + 1);
            const userScore = scores[holeNumber];
            const teeHole = tee?.holes?.[startIndex + index];
            const points = stablefordPoints(userScore, hole.par, hole.handicap, handicapValue);
            const look = userScore && hole.par ? scoreLook(userScore, hole.par) : null;

            return (
              <View key={holeNumber} style={styles.holeCard}>
                <Text style={styles.holeNumberText}>{holeNumber}</Text>
                <Text style={styles.holeLabel}>Hole</Text>

                <Text style={styles.parText}>{hole.par}</Text>
                <Text style={styles.holeLabel}>Par</Text>

                <Text style={styles.hcpText}>{hole.handicap || '-'}</Text>
                <Text style={styles.holeLabel}>SI</Text>

                {teeHole?.yardage && (
                  <>
                    <Text style={styles.yardageText}>{teeHole.yardage}</Text>
                    <Text style={styles.holeLabel}>Yds</Text>
                  </>
                )}

                {isViewingOwnScorecard ? (
                  <TextInput
                    style={[
                      styles.scoreInput,
                      look?.fill ? { backgroundColor: look.fill, borderColor: look.fill, color: look.text } : null,
                    ]}
                    value={userScore ? userScore.toString() : ''}
                    onChangeText={(text) => handleScoreChange(holeNumber, text)}
                    keyboardType="numeric"
                    maxLength={2}
                    placeholder="-"
                    placeholderTextColor={colors.placeholder}
                    returnKeyType="done"
                    selectTextOnFocus={true}
                    autoCorrect={false}
                    autoCapitalize="none"
                    accessibilityLabel={`Score for hole ${holeNumber}`}
                  />
                ) : (
                  <View style={styles.readOnlyScore}>
                    {userScore ? (
                      <ScoreMark score={userScore} par={hole.par} size={44} />
                    ) : (
                      <Text style={styles.scoreText}>-</Text>
                    )}
                  </View>
                )}
                <Text style={styles.holeLabel}>Score</Text>

                <Text style={[styles.stablefordText, points > 0 && styles.stablefordTextFilled]}>
                  {userScore ? points : '-'}
                </Text>
                <Text style={styles.holeLabel}>Points</Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    );
  };

  const playerLabel = isViewingOwnScorecard ? 'Your card' : `${currentPlayer?.username}'s card`;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ paddingBottom: 32 }}>
      <SaveStatusBanner />
      <ClubHeader
        onBack={() => navigation.goBack()}
        eyebrow={(tournamentName || '').toUpperCase()}
        title={course.name}
        meta={`${playerLabel}${tee ? ` · ${tee.name} tees` : ''}`}
      />

      {/* Course Summary */}
      <View style={styles.summary}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>PAR</Text>
          <Text style={styles.summaryValue}>{course.totalPar}</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>SCORE</Text>
          <Text style={styles.summaryValue}>
            {round.holesPlayed > 0 ? `${round.gross}` : '-'}
          </Text>
          {round.holesPlayed > 0 && (
            <Text style={styles.summaryNote}>{formatToPar(round.toPar)}{round.complete ? '' : ` thru ${round.holesPlayed}`}</Text>
          )}
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>POINTS</Text>
          <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? round.points : '-'}</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>HCP</Text>
          {isViewingOwnScorecard ? (
            <TextInput
              style={styles.handicapInput}
              value={courseHandicap}
              onChangeText={handleHandicapChange}
              keyboardType="numeric"
              maxLength={2}
              placeholder="0"
              placeholderTextColor={colors.placeholder}
              returnKeyType="done"
              selectTextOnFocus={true}
              autoCorrect={false}
              autoCapitalize="none"
              accessibilityLabel="Course handicap"
            />
          ) : (
            <Text style={styles.summaryValue}>{courseHandicap || '0'}</Text>
          )}
        </View>
      </View>

      <View style={styles.segment}>
        {([['detail', 'Hole by hole'], ['simple', 'Whole round']] as const).map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.segmentItem, view === key && styles.segmentItemActive]}
            onPress={() => switchView(key)}
            activeOpacity={0.8}
          >
            <Text style={[styles.segmentText, view === key && styles.segmentTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {view === 'simple' ? (
        <View style={styles.simpleWrap}>
          <RoundCard
            holes={course.holes || []}
            rows={[{ id: currentPlayer?.id || 'me', name: isViewingOwnScorecard ? 'You' : currentPlayer?.username || 'Score', scores }]}
          />
        </View>
      ) : (
        <>
          <View style={styles.nineSection}>
            <Text style={styles.nineTitle}>Front 9</Text>
            {renderHoles(course.holes?.slice(0, 9) || [], 0)}
          </View>
          {course.holes?.length > 9 && (
            <View style={styles.nineSection}>
              <Text style={styles.nineTitle}>Back 9</Text>
              {renderHoles(course.holes.slice(9), 9)}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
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
  handicapInput: {
    width: 56,
    height: 40,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    backgroundColor: colors.ground,
  },
  segment: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 14,
    backgroundColor: colors.surfaceSunk,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 3,
  },
  segmentItem: {
    flex: 1,
    minHeight: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.green,
  },
  segmentText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.muted,
  },
  segmentTextActive: {
    color: colors.cream,
  },
  simpleWrap: {
    padding: 12,
    paddingTop: 14,
  },
  nineSection: {
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  nineTitle: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  holesContainer: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 8,
    gap: 6,
  },
  holeCard: {
    backgroundColor: colors.surfaceSunk,
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 6,
    minWidth: 62,
    alignItems: 'center',
  },
  holeNumberText: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '600',
    color: colors.green,
  },
  parText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.ink,
  },
  hcpText: {
    fontSize: 14,
    color: colors.muted,
  },
  yardageText: {
    fontSize: 12,
    color: colors.muted,
  },
  holeLabel: {
    fontSize: 10,
    color: colors.muted,
    marginBottom: 6,
    textTransform: 'uppercase',
    fontWeight: '600',
    letterSpacing: 0.6,
  },
  scoreInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: 9,
    width: 46,
    height: 46,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    color: colors.ink,
    backgroundColor: colors.surface,
    marginBottom: 2,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  readOnlyScore: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  scoreText: {
    fontSize: 16,
    color: colors.placeholder,
  },
  stablefordText: {
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.placeholder,
  },
  stablefordTextFilled: {
    color: colors.brass,
  },
});
