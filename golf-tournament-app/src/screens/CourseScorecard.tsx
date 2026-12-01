import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput } from 'react-native';
import { AppNavigation, AppRoute } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { queueSave, pendingValue, useOutbox } from '../services/scoreOutbox';
import SaveStatusBanner from '../components/SaveStatusBanner';
import ScoreMark from '../components/ScoreMark';
import { showAlert } from '../utils/notify';
import { stablefordPoints, roundStats, scoreLook, formatToPar } from '../utils/scoring';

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

export default function CourseScorecard({ navigation, route, user, sessionToken }: Props) {
  const { course, tournamentId, tournamentName, selectedTeeIndex = 0, viewingPlayer, preloadedScores, preloadedHandicap } = route.params;

  // Determine which player's scorecard we're viewing
  const currentPlayer = viewingPlayer || user;
  const isViewingOwnScorecard = !viewingPlayer || viewingPlayer.id === user?.id;
  const [scores, setScores] = useState<{ [key: number]: number }>({});
  const [courseHandicap, setCourseHandicap] = useState<string>('');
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
        <View style={styles.header}>
          <Text style={styles.title}>Course not found</Text>
        </View>
      </View>
    );
  }

  const tee = course.tees?.[selectedTeeIndex] || course.tees?.[0];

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

        // Load course handicap
        const playerCourseHandicap = pendingValue(keyFor())?.courseHandicap ?? data.tournament.handicaps?.[currentPlayer.id]?.[course.id];
        if (playerCourseHandicap !== undefined) {
          setCourseHandicap(playerCourseHandicap.toString());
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
      <ScrollView horizontal showsHorizontalScrollIndicator={true} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <View style={styles.holesContainer}>
          {holes.map((hole, index) => {
            const holeNumber = hole.number || (startIndex + index + 1);
            const userScore = scores[holeNumber];
            const teeHole = tee?.holes?.[startIndex + index];
            const points = stablefordPoints(userScore, hole.par, hole.handicap, handicapValue);
            const look = userScore ? scoreLook(userScore, hole.par) : null;
            const isRound = look?.shape === 'circle' || look?.shape === 'doubleCircle';
            const isDouble = look?.shape === 'doubleCircle' || look?.shape === 'doubleSquare';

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
                      look && {
                        color: look.color,
                        borderColor: look.shape === 'none' ? '#9e9e9e' : look.color,
                        borderRadius: isRound ? 24 : 4,
                        borderWidth: isDouble ? 4 : 2,
                      }
                    ]}
                    value={userScore ? userScore.toString() : ''}
                    onChangeText={(text) => handleScoreChange(holeNumber, text)}
                    keyboardType="numeric"
                    maxLength={2}
                    placeholder="-"
                    placeholderTextColor="#999"
                    returnKeyType="done"
                    selectTextOnFocus={true}
                    autoCorrect={false}
                    autoCapitalize="none"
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

  return (
    <ScrollView style={styles.container}>
      <SaveStatusBanner />
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <View style={styles.headerTop}>
          <View style={styles.headerLeft}>
            <Text style={styles.title}>{course.name}</Text>
            <Text style={styles.tournamentInfo}>{tournamentName}</Text>
            {!isViewingOwnScorecard && (
              <Text style={styles.playerInfo}>
                Viewing: {currentPlayer.username}'s scorecard
              </Text>
            )}
            {tee && (
              <Text style={styles.teeInfo}>Playing from: {tee.name}</Text>
            )}
          </View>
          <View style={styles.headerRight}>
            <Text style={styles.handicapLabel}>Course HCP</Text>
            {isViewingOwnScorecard ? (
              <TextInput
                style={styles.handicapInput}
                value={courseHandicap}
                onChangeText={handleHandicapChange}
                keyboardType="numeric"
                maxLength={2}
                placeholder="0"
                placeholderTextColor="rgba(255,255,255,0.5)"
                returnKeyType="done"
                selectTextOnFocus={true}
                autoCorrect={false}
                autoCapitalize="none"
              />
            ) : (
              <View style={[styles.handicapInput, styles.readOnlyHandicap]}>
                <Text style={styles.handicapText}>{courseHandicap || '0'}</Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Course Summary */}
      <View style={styles.summarySection}>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Par</Text>
          <Text style={styles.summaryValue}>{course.totalPar}</Text>
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>{isViewingOwnScorecard ? 'Your Score' : 'Score'}</Text>
          <Text style={styles.summaryValue}>
            {round.holesPlayed > 0 ? `${round.gross} (${formatToPar(round.toPar)})` : '-'}
          </Text>
          {round.holesPlayed > 0 && !round.complete && (
            <Text style={styles.summaryThru}>thru {round.holesPlayed}</Text>
          )}
        </View>
        <View style={styles.summaryItem}>
          <Text style={styles.summaryLabel}>Stableford Points</Text>
          <Text style={styles.summaryValue}>{round.holesPlayed > 0 ? round.points : '-'}</Text>
        </View>
      </View>

      {/* Key to the score marks */}
      <View style={styles.legend}>
        {[[2, 'Eagle'], [3, 'Birdie'], [4, 'Par'], [5, 'Bogey'], [6, 'Double+']].map(([score, label]) => (
          <View key={label} style={styles.legendItem}>
            <ScoreMark score={score as number} par={4} size={26} />
            <Text style={styles.legendText}>{label}</Text>
          </View>
        ))}
      </View>

      {/* Front 9 */}
      <View style={styles.nineSection}>
        <Text style={styles.nineTitle}>Front 9</Text>
        {renderHoles(course.holes?.slice(0, 9) || [], 0)}
      </View>

      {/* Back 9 */}
      {course.holes?.length > 9 && (
        <View style={styles.nineSection}>
          <Text style={styles.nineTitle}>Back 9</Text>
          {renderHoles(course.holes.slice(9), 9)}
        </View>
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f2f5f2',
  },

  // Header
  header: {
    backgroundColor: '#062612',
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 20,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: -12,
    marginBottom: 6,
  },
  backButtonText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    fontWeight: '500',
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  headerLeft: {
    flex: 1,
    marginRight: 16,
  },
  headerRight: {
    alignItems: 'center',
  },
  title: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#ffffff',
    marginBottom: 4,
  },
  tournamentInfo: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.7)',
    marginBottom: 3,
  },
  teeInfo: {
    fontSize: 13,
    color: '#a5d6a7',
    fontWeight: '600',
  },
  playerInfo: {
    fontSize: 13,
    color: '#a5d6a7',
    fontWeight: '600',
    marginBottom: 3,
  },
  handicapLabel: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.7)',
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  handicapInput: {
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.4)',
    borderRadius: 10,
    width: 64,
    height: 52,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: 'bold',
    backgroundColor: 'rgba(255,255,255,0.15)',
    color: '#ffffff',
  },
  readOnlyScore: {
    width: 48,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  readOnlyHandicap: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  handicapText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#ffffff',
  },
  scoreText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },

  // Summary bar
  summarySection: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingVertical: 16,
    paddingHorizontal: 20,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e8ece8',
  },
  summaryItem: {
    alignItems: 'center',
  },
  summaryThru: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#ffffff',
    borderBottomWidth: 1,
    borderBottomColor: '#e8ece8',
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendText: {
    fontSize: 12,
    color: '#555',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2e7d32',
  },

  // Scorecard
  nineSection: {
    padding: 16,
    paddingTop: 20,
  },
  nineTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#062612',
    marginBottom: 12,
    letterSpacing: 0.5,
  },
  holesContainer: {
    flexDirection: 'row',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  holeCard: {
    backgroundColor: '#fafafa',
    borderRadius: 8,
    padding: 10,
    marginRight: 8,
    minWidth: 68,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#eeeeee',
  },
  holeNumberText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#062612',
    marginBottom: 2,
  },
  parText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  hcpText: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  yardageText: {
    fontSize: 12,
    color: '#888',
    marginBottom: 2,
  },
  holeLabel: {
    fontSize: 10,
    color: '#767676',
    marginBottom: 6,
    textTransform: 'uppercase',
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  scoreInput: {
    borderWidth: 2,
    borderColor: '#e0e0e0',
    borderRadius: 8,
    width: 48,
    height: 48,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: 'bold',
    backgroundColor: '#fff',
    marginBottom: 2,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  stablefordText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#767676',
    textAlign: 'center',
    marginBottom: 2,
  },
  stablefordTextFilled: {
    color: '#7b1fa2',
  },
});