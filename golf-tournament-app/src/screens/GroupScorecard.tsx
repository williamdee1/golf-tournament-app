import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, TextInput, Modal } from 'react-native';
import Text from '../components/Text';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';
import { queueSave, pendingValue, useOutbox } from '../services/scoreOutbox';
import SaveStatusBanner from '../components/SaveStatusBanner';
import ScoreMark from '../components/ScoreMark';
import RoundCard from '../components/RoundCard';
import { HeaderButton, Icon } from '../components/ui';
import { confirmAction } from '../utils/notify';
import { holeNumberOf, isScored, pickupScore, roundStats, scoreLook, stablefordPoints, strokesReceived, formatOf, formatToPar, TournamentFormat, DEFAULT_FORMAT, matchPlay, describeMatch, MATCH_ALLOWANCES } from '../utils/scoring';
import { colors, fonts, radius, shadow, stripes } from '../theme';

// One-tap scores, relative to par
const QUICK_SCORES: { diff: number; label: string }[] = [
  { diff: -1, label: 'Birdie' },
  { diff: 0, label: 'Par' },
  { diff: 1, label: 'Bogey' },
  { diff: 2, label: 'Double' },
];

// Guests have app-made ids; the server only accepts this form
const newGuestId = () => 'guest_' + Math.random().toString(36).substr(2, 6);
const isGuest = (playerId: string) => playerId.startsWith('guest_');

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type Mode = 'hole' | 'round' | 'sideGame';

export default function GroupScorecard({ navigation, route, user, sessionToken }: Props) {
  const { course, tournamentId, tournamentName, selectedTeeIndex } = route.params;

  // The scorecard as last loaded: who's on it and its side game can change (here or on another phone)
  const [scorecard, setScorecard] = useState<any>(route.params.scorecard);
  const scorecardRef = useRef<any>(route.params.scorecard);
  const [tournamentPlayers, setTournamentPlayers] = useState<any[]>([]);
  const [tournamentCreatorId, setTournamentCreatorId] = useState<string | null>(null);

  const [currentHoleIndex, setCurrentHoleIndex] = useState(0);
  const [mode, setMode] = useState<Mode>('hole');
  // The player whose row is open with the quick picks. None to start with: tap a player to open them.
  const [activePlayerId, setActivePlayerId] = useState<string | null>(null);
  // How the tournament is ranked, for each player's running total
  const [format, setFormat] = useState<TournamentFormat>(DEFAULT_FORMAT);
  const [scores, setScores] = useState<{ [playerId: string]: { [hole: number]: number } }>({});
  const [pickups, setPickups] = useState<{ [playerId: string]: { [hole: number]: boolean } }>({});
  const [handicaps, setHandicaps] = useState<{ [playerId: string]: number }>({});
  const [editingHandicap, setEditingHandicap] = useState<string | null>(null);
  const [handicapText, setHandicapText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(route.params.scorecard.submitted || false);
  const [submitError, setSubmitError] = useState('');

  // Edit group: a draft of the players, guests and side game
  const [showEdit, setShowEdit] = useState(false);
  const [draftPlayerIds, setDraftPlayerIds] = useState<string[]>([]);
  const [draftGuests, setDraftGuests] = useState<{ id: string; name: string }[]>([]);
  const [draftGuestName, setDraftGuestName] = useState('');
  const [draftSideGame, setDraftSideGame] = useState<'none' | 'topX' | 'team' | 'match'>('none');
  const [draftTopX, setDraftTopX] = useState<1 | 2 | 3>(1);
  const [draftAllowance, setDraftAllowance] = useState(100);
  // Team / side for each player: 0 = A, 1 = B, -1 = not in the match (match play only)
  const [draftTeams, setDraftTeams] = useState<{ [playerId: string]: 0 | 1 | -1 }>({});
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');

  const outbox = useOutbox();
  // When this device last changed a score, handicap or submission (see loadData)
  const lastEditAt = useRef(0);

  const holes = course.holes || [];
  const currentHole = holes[currentHoleIndex];
  const tee = course.tees?.[selectedTeeIndex || 0] || course.tees?.[0];
  const playerIds: string[] = scorecard.playerIds || [];

  useEffect(() => {
    loadData(true);
    // Pick up scores entered on the other phones in the group
    const timer = setInterval(() => loadData(), 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadData();
    };
    const canWatchVisibility = typeof document !== 'undefined' && !!document.addEventListener;
    if (canWatchVisibility) document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      if (canWatchVisibility) document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  // The server refused a save (e.g. the tournament ended), so show what it actually has
  useEffect(() => {
    if (outbox.rejection) loadData();
  }, [outbox.rejection]);

  // Outbox keys: one per player per hole, plus one for the handicap
  const playerKeyPrefix = (playerId: string) => isGuest(playerId)
    ? `guest|${tournamentId}|${scorecard.id}|${playerId}|`
    : `score|${tournamentId}|${course.id}|${playerId}|`;
  const keyFor = (playerId: string, holeNumber?: number) => playerKeyPrefix(playerId) + (holeNumber ?? 'hcp');

  // jumpToNextHole: on first load, open the first hole someone still needs a score on
  const loadData = async (jumpToNextHole = false) => {
    const startedAt = Date.now();
    try {
      const response = await fetch(API_ENDPOINTS.tournamentDetail(tournamentId), {
        headers: { 'Authorization': `Bearer ${sessionToken}` }
      });
      const data = await response.json();
      // Something changed on this device while loading, so this copy may be older than the screen
      if (startedAt < lastEditAt.current) return;
      if (data.success && data.tournament) {
        const t = data.tournament;
        const card = (t.scorecards || []).find((s: any) => s.id === scorecardRef.current.id) || scorecardRef.current;
        scorecardRef.current = card;
        setScorecard(card);
        setTournamentPlayers(t.players || []);
        setTournamentCreatorId(t.createdBy);
        setFormat(formatOf(t));

        const newScores: any = {};
        const newHandicaps: any = {};
        for (const playerId of card.playerIds) {
          if (isGuest(playerId)) {
            newScores[playerId] = card.guestScores?.[playerId] || {};
            const h = card.guestHandicaps?.[playerId];
            if (h !== undefined) newHandicaps[playerId] = h;
          } else {
            newScores[playerId] = t.scores?.[playerId]?.[course.id] || {};
            const h = t.handicaps?.[playerId]?.[course.id];
            if (h !== undefined) newHandicaps[playerId] = h;
          }

          // Keep this device's changes that haven't reached the server yet
          newScores[playerId] = { ...newScores[playerId] };
          holes.forEach((hole: any, i: number) => {
            const hNum = holeNumberOf(hole, i);
            const pending = pendingValue(keyFor(playerId, hNum));
            if (pending === undefined) return;
            if (pending.score === null) delete newScores[playerId][hNum];
            else newScores[playerId][hNum] = pending.score;
          });
          const pendingHandicap = pendingValue(keyFor(playerId));
          if (pendingHandicap !== undefined) newHandicaps[playerId] = pendingHandicap.courseHandicap;
        }
        setScores(newScores);
        setHandicaps(newHandicaps);
        setSubmitted(!!card.submitted);

        if (!jumpToNextHole) return;
        const firstUnscored = holes.findIndex((hole: any, i: number) =>
          card.playerIds.some((pid: string) => !isScored(newScores[pid]?.[holeNumberOf(hole, i)])));
        const holeIndex = firstUnscored === -1 ? holes.length - 1 : firstUnscored;
        setCurrentHoleIndex(holeIndex);
      }
    } catch (error) {
      console.error('Error loading data:', error);
    }
  };

  const handicapOf = (playerId: string): number => handicaps[playerId] ?? 0;

  const goToHole = (index: number) => {
    setCurrentHoleIndex(index);
    setActivePlayerId(null);
    setMode('hole');
  };

  // Records a score (null clears the hole). Picking up records the lowest score worth 0 points,
  // shown with a * on this device.
  const setScore = (playerId: string, holeNumber: number, score: number | null, pickedUp = false) => {
    setPickups(prev => ({
      ...prev,
      [playerId]: { ...(prev[playerId] || {}), [holeNumber]: pickedUp }
    }));
    saveScore(playerId, holeNumber, score);
  };

  // A quick pick or pick-up settles the hole for that player, so their row closes
  const setScoreAndClose = (playerId: string, holeNumber: number, score: number, pickedUp = false) => {
    setScore(playerId, holeNumber, score, pickedUp);
    setActivePlayerId(null);
  };

  // A player's running total in the tournament's terms
  const runningTotal = (round: ReturnType<typeof roundStats>) =>
    round.holesPlayed === 0 ? 'No scores yet'
      : format.scoring === 'stableford' ? `${round.points} pts thru ${round.holesPlayed}`
      : format.scoring === 'net' ? `Net ${formatToPar(round.netToPar)} thru ${round.holesPlayed}`
      : `${formatToPar(round.toPar)} thru ${round.holesPlayed}`;

  // − and + step from the current score; the first tap on an empty hole gives par, whichever button it is
  const stepScore = (playerId: string, holeNumber: number, current: number | undefined, par: number, delta: number) => {
    const next = current === undefined ? par : Math.min(20, Math.max(1, current + delta));
    setScore(playerId, holeNumber, next);
  };

  // Shows the score straight away; the outbox gets it to the server (retrying if the signal drops)
  const saveScore = (playerId: string, holeNumber: number, score: number | null) => {
    lastEditAt.current = Date.now();
    setScores(prev => {
      const playerScores = { ...(prev[playerId] || {}) };
      if (score === null) delete playerScores[holeNumber];
      else playerScores[holeNumber] = score;
      return { ...prev, [playerId]: playerScores };
    });
    if (isGuest(playerId)) {
      queueSave(keyFor(playerId, holeNumber), API_ENDPOINTS.saveGuestScore(tournamentId, scorecard.id, holeNumber),
        { guestId: playerId, score }, sessionToken || '');
    } else {
      queueSave(keyFor(playerId, holeNumber), API_ENDPOINTS.saveScore(tournamentId, course.id, holeNumber),
        { score, targetPlayerId: playerId }, sessionToken || '');
    }
  };

  const saveHandicap = (playerId: string, handicap: number) => {
    lastEditAt.current = Date.now();
    setHandicaps(prev => ({ ...prev, [playerId]: handicap }));
    if (isGuest(playerId)) {
      queueSave(keyFor(playerId), API_ENDPOINTS.saveGuestHandicap(tournamentId, scorecard.id),
        { guestId: playerId, courseHandicap: handicap }, sessionToken || '');
    } else {
      queueSave(keyFor(playerId), API_ENDPOINTS.saveHandicap(tournamentId, course.id),
        { courseHandicap: handicap, targetPlayerId: playerId }, sessionToken || '');
    }
  };

  const handleSubmitScorecard = () => {
    const unsaved = outbox.pendingKeys.filter(key => playerIds.some((pid: string) => key.startsWith(playerKeyPrefix(pid)))).length;
    confirmAction(
      (unsaved > 0 ? `${unsaved} score${unsaved === 1 ? " hasn't" : "s haven't"} reached the server yet, but will keep retrying. ` : '') +
        'Submit this scorecard? Scores will be locked but you can re-open to edit if needed.',
      async () => {
        setIsSubmitting(true);
        setSubmitError('');
        try {
          const response = await fetch(API_ENDPOINTS.submitScorecard(tournamentId, scorecard.id), {
            method: 'PATCH',
            headers: { 'Authorization': `Bearer ${sessionToken}` },
          });
          const data = await response.json();
          if (data.success) {
            lastEditAt.current = Date.now();
            setSubmitted(true);
          }
          else setSubmitError(data.error || 'Could not submit the scorecard. Please try again.');
        } catch (error) {
          setSubmitError('No connection. Please try submitting again.');
        } finally {
          setIsSubmitting(false);
        }
      }
    );
  };

  const handleUnsubmit = () => {
    confirmAction(
      'Re-open this scorecard so scores can be edited?',
      async () => {
        setIsSubmitting(true);
        setSubmitError('');
        try {
          const response = await fetch(API_ENDPOINTS.unsubmitScorecard(tournamentId, scorecard.id), {
            method: 'PATCH',
            headers: { 'Authorization': `Bearer ${sessionToken}` },
          });
          const data = await response.json();
          if (data.success) {
            lastEditAt.current = Date.now();
            setSubmitted(false);
          }
          else setSubmitError(data.error || 'Could not re-open the scorecard. Please try again.');
        } catch (error) {
          setSubmitError('No connection. Please try again.');
        } finally {
          setIsSubmitting(false);
        }
      }
    );
  };

  // ── Edit group ───────────────────────────────────────────────────────────
  const canEditGroup = playerIds.includes(user?.id) || scorecard.createdBy === user?.id || tournamentCreatorId === user?.id;

  const openEdit = () => {
    setDraftPlayerIds(playerIds.filter(id => !isGuest(id)));
    setDraftGuests(scorecard.guestPlayers || []);
    setDraftGuestName('');
    const sideGame = scorecard.sideGame;
    setDraftSideGame(sideGame?.type === 'topX' || sideGame?.type === 'team' || sideGame?.type === 'match' ? sideGame.type : 'none');
    setDraftTopX(sideGame?.x || 1);
    setDraftAllowance(sideGame?.allowance || 100);
    // In a match, a player without a side is sitting it out
    setDraftTeams(sideGame?.type === 'match'
      ? Object.fromEntries(playerIds.map(id => [id, sideGame.teamAssignments?.[id] ?? -1]))
      : { ...(sideGame?.teamAssignments || {}) });
    setEditError('');
    setShowEdit(true);
  };

  const draftMemberIds = [...draftPlayerIds, ...draftGuests.map(g => g.id)];
  const draftName = (id: string) =>
    tournamentPlayers.find(p => p.id === id)?.username || draftGuests.find(g => g.id === id)?.name || scorecard.playerNames?.[id] || 'Player';

  const chooseSideGame = (type: 'none' | 'topX' | 'team' | 'match') => {
    setDraftSideGame(type);
    if (type === 'team' || type === 'match') {
      // Split anyone without a team between the two, alternately
      setDraftTeams(prev => {
        const next = { ...prev };
        draftMemberIds.forEach((id, i) => { if (next[id] !== 0 && next[id] !== 1) next[id] = (i % 2) as 0 | 1; });
        return next;
      });
    }
  };

  const addDraftGuest = () => {
    const name = draftGuestName.trim();
    if (!name) return;
    const guest = { id: newGuestId(), name: name.slice(0, 40) };
    setDraftGuests(prev => [...prev, guest]);
    setDraftTeams(prev => ({ ...prev, [guest.id]: (draftMemberIds.length % 2) as 0 | 1 }));
    setDraftGuestName('');
  };

  const saveEdit = async () => {
    if (draftMemberIds.length === 0) {
      setEditError('A scorecard needs at least one player.');
      return;
    }
    if (draftSideGame === 'match') {
      const sides = draftMemberIds.map(id => draftTeams[id] ?? -1);
      if (!sides.includes(0) || !sides.includes(1)) {
        setEditError('Match play needs at least one player on each side.');
        return;
      }
    }
    setIsSavingEdit(true);
    setEditError('');
    const sideGame = draftSideGame === 'topX'
      ? { type: 'topX', x: draftTopX }
      : draftSideGame === 'team'
      ? { type: 'team', teamAssignments: Object.fromEntries(draftMemberIds.map(id => [id, draftTeams[id] === 1 ? 1 : 0])) }
      : draftSideGame === 'match'
      ? { type: 'match', allowance: draftAllowance, teamAssignments: Object.fromEntries(draftMemberIds.filter(id => draftTeams[id] === 0 || draftTeams[id] === 1).map(id => [id, draftTeams[id]])) }
      : null;
    try {
      const response = await fetch(API_ENDPOINTS.updateScorecard(tournamentId, scorecard.id), {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerIds: draftPlayerIds, guestPlayers: draftGuests, sideGame }),
      });
      const data = await response.json();
      if (data.success) {
        scorecardRef.current = data.scorecard;
        setScorecard(data.scorecard);
        setShowEdit(false);
        if (!data.scorecard.sideGame && mode === 'sideGame') setMode('hole');
        loadData();
      } else {
        setEditError(data.error || 'Could not save the changes. Please try again.');
      }
    } catch (error) {
      setEditError('No connection. Please try again.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // ── Side game ────────────────────────────────────────────────────────────
  // Per-hole Stableford for a player (uses live scores + handicaps)
  const holePoints = (playerId: string, hole: any, index: number): number =>
    stablefordPoints(scores[playerId]?.[holeNumberOf(hole, index)], hole.par, hole.handicap, handicapOf(playerId));

  // Worked out from the scores, so a side game added part-way through also covers the holes already played
  const buildSideGameRows = () => {
    if (!scorecard.sideGame || scorecard.sideGame.type === 'match') return null;
    const sideGame = scorecard.sideGame;

    return holes.map((hole: any, index: number) => {
      const hNum = holeNumberOf(hole, index);
      const pts = playerIds.map(id => holePoints(id, hole, index));
      // True only if at least one player has actually entered a score for this hole
      const hasScore = playerIds.some(id => isScored(scores[id]?.[hNum]));

      if (sideGame.type === 'topX') {
        const x = sideGame.x || 1;
        const sorted = [...pts].sort((a, b) => b - a);
        const topPts = sorted.slice(0, x).reduce((s, v) => s + v, 0);
        return { hNum, par: hole.par, value: topPts, hasScore };
      } else {
        const assignments = sideGame.teamAssignments || {};
        const sumA = playerIds.filter(id => assignments[id] === 0).reduce((s, id) => s + holePoints(id, hole, index), 0);
        const sumB = playerIds.filter(id => assignments[id] === 1).reduce((s, id) => s + holePoints(id, hole, index), 0);
        return { hNum, par: hole.par, teamA: sumA, teamB: sumB, hasScore };
      }
    });
  };

  if (!currentHole) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>No hole data available for this course.</Text>
      </View>
    );
  }

  const holeNumber = holeNumberOf(currentHole, currentHoleIndex);
  const holePar = currentHole.par;
  const holeSI = currentHole.handicap || 0;
  const isFirstHole = currentHoleIndex === 0;
  const isLastHole = currentHoleIndex === holes.length - 1;
  const scoredCount = playerIds.filter((pid: string) => isScored(scores[pid]?.[holeNumber])).length;
  const currentHoleDone = scoredCount === playerIds.length;
  const holeYardage = tee?.holes?.[currentHoleIndex]?.yards || currentHole.yardages?.[(tee?.name || '').toLowerCase()] || currentHole.yards || currentHole.yardage;
  const nameOf = (id: string) => scorecard.playerNames?.[id] || 'Player';

  const renderMatch = () => {
    const assignments = scorecard.sideGame.teamAssignments || {};
    const sideA = playerIds.filter(id => assignments[id] === 0);
    const sideB = playerIds.filter(id => assignments[id] === 1);
    const nameA = sideA.map(nameOf).join(' & ') || 'Side A';
    const nameB = sideB.map(nameOf).join(' & ') || 'Side B';
    const allowance = scorecard.sideGame.allowance || 100;
    const match = matchPlay(holes, sideA, sideB, scores, handicaps, allowance);
    const leadText = (lead: number) => (lead === 0 ? 'AS' : `${lead > 0 ? 'A' : 'B'} ${Math.abs(lead)} up`);

    return (
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Match play</Text>
        <Text style={styles.panelSub}>
          {sideA.length > 1 || sideB.length > 1 ? 'Best net score on each side wins the hole. ' : 'Lower net score wins the hole. '}
          {allowance < 100 ? `Handicaps at ${allowance}%, then strokes` : 'Strokes'} are the difference from the lowest in the match. Counts every hole played, including those before the game was added.
        </Text>
        <View style={styles.matchCard}>
          <Text style={styles.matchStatus}>{describeMatch(match, nameA, nameB)}</Text>
          <View style={styles.teamTotals}>
            <View style={[styles.teamTotal, match.lead > 0 && styles.teamTotalLeading]}>
              <Text style={styles.teamLabel}>SIDE A</Text>
              <Text style={styles.teamNames} numberOfLines={2}>{nameA}</Text>
            </View>
            <View style={[styles.teamTotal, match.lead < 0 && styles.teamTotalLeading]}>
              <Text style={styles.teamLabel}>SIDE B</Text>
              <Text style={styles.teamNames} numberOfLines={2}>{nameB}</Text>
            </View>
          </View>
        </View>
        <View style={styles.table}>
          <View style={[styles.tableRow, styles.tableHead]}>
            <Text style={[styles.tableHeadText, { width: 44 }]}>Hole</Text>
            <Text style={[styles.tableHeadText, { width: 36 }]}>Par</Text>
            <Text style={[styles.tableHeadText, styles.tableNum]}>A net</Text>
            <Text style={[styles.tableHeadText, styles.tableNum]}>B net</Text>
            <Text style={[styles.tableHeadText, styles.matchCol]}>Match</Text>
          </View>
          {match.holes.map(row => (
            <View key={row.holeNumber} style={styles.tableRow}>
              <Text style={[styles.tableText, { width: 44 }]}>{row.holeNumber}</Text>
              <Text style={[styles.tableMuted, { width: 36 }]}>{row.par}</Text>
              <Text style={[styles.tableNumText, styles.tableNum, row.winner === 'A' && styles.tableStrong]}>{row.netA ?? '–'}</Text>
              <Text style={[styles.tableNumText, styles.tableNum, row.winner === 'B' && styles.tableStrong]}>{row.netB ?? '–'}</Text>
              <Text style={[styles.matchCell, styles.matchCol, !row.winner && styles.tableMuted]}>
                {row.winner ? leadText(row.lead) : '–'}
              </Text>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderSideGame = () => {
    const sideGame = scorecard.sideGame;
    if (sideGame.type === 'match') return renderMatch();
    const rows: any[] = buildSideGameRows() || [];
    const isTopX = sideGame.type === 'topX';
    const assignments = sideGame.teamAssignments || {};
    const teamANames = playerIds.filter(id => assignments[id] === 0).map(nameOf).join(', ') || 'Team A';
    const teamBNames = playerIds.filter(id => assignments[id] === 1).map(nameOf).join(', ') || 'Team B';
    const totalA = rows.reduce((s, r) => s + (r.hasScore ? (r.teamA || 0) : 0), 0);
    const totalB = rows.reduce((s, r) => s + (r.hasScore ? (r.teamB || 0) : 0), 0);
    let running = 0;

    return (
      <View style={styles.panel}>
        <Text style={styles.panelTitle}>{isTopX ? `Best ${sideGame.x} score${sideGame.x === 1 ? '' : 's'} per hole` : 'Team game'}</Text>
        <Text style={styles.panelSub}>Stableford points{isTopX ? ', added up' : ' per team'}. Counts every hole played, including those before the game was added.</Text>
        {!isTopX && (
          <View style={styles.teamTotals}>
            <View style={[styles.teamTotal, totalA > totalB && styles.teamTotalLeading]}>
              <Text style={styles.teamNames} numberOfLines={2}>{teamANames}</Text>
              <Text style={styles.teamScore}>{totalA}</Text>
            </View>
            <View style={[styles.teamTotal, totalB > totalA && styles.teamTotalLeading]}>
              <Text style={styles.teamNames} numberOfLines={2}>{teamBNames}</Text>
              <Text style={styles.teamScore}>{totalB}</Text>
            </View>
          </View>
        )}
        <View style={styles.table}>
          <View style={[styles.tableRow, styles.tableHead]}>
            <Text style={[styles.tableHeadText, { width: 48 }]}>Hole</Text>
            <Text style={[styles.tableHeadText, { width: 40 }]}>Par</Text>
            {isTopX ? (
              <>
                <Text style={[styles.tableHeadText, styles.tableNum]}>Pts</Text>
                <Text style={[styles.tableHeadText, styles.tableNum]}>Total</Text>
              </>
            ) : (
              <>
                <Text style={[styles.tableHeadText, styles.tableNum]}>Team A</Text>
                <Text style={[styles.tableHeadText, styles.tableNum]}>Team B</Text>
              </>
            )}
          </View>
          {rows.map(row => {
            if (row.hasScore && isTopX) running += row.value || 0;
            return (
              <View key={row.hNum} style={styles.tableRow}>
                <Text style={[styles.tableText, { width: 48 }]}>{row.hNum}</Text>
                <Text style={[styles.tableMuted, { width: 40 }]}>{row.par}</Text>
                {isTopX ? (
                  <>
                    <Text style={[styles.tableNumText, styles.tableNum]}>{row.hasScore ? row.value : '–'}</Text>
                    <Text style={[styles.tableNumText, styles.tableNum, styles.tableStrong]}>{row.hasScore ? running : '–'}</Text>
                  </>
                ) : (
                  <>
                    <Text style={[styles.tableNumText, styles.tableNum, row.hasScore && row.teamA > row.teamB && styles.tableStrong]}>{row.hasScore ? row.teamA : '–'}</Text>
                    <Text style={[styles.tableNumText, styles.tableNum, row.hasScore && row.teamB > row.teamA && styles.tableStrong]}>{row.hasScore ? row.teamB : '–'}</Text>
                  </>
                )}
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  const renderPlayer = (playerId: string) => {
    const playerName = nameOf(playerId);
    const rawScore = scores[playerId]?.[holeNumber];
    const currentScore = isScored(rawScore) ? rawScore : undefined;
    const pickedUp = currentScore !== undefined && !!pickups[playerId]?.[holeNumber];
    const handicap = handicaps[playerId];
    const strokesThisHole = handicap !== undefined ? strokesReceived(handicap, currentHole.handicap) : 0;
    const look = currentScore !== undefined && holePar ? scoreLook(currentScore, holePar) : null;
    const points = currentScore !== undefined ? stablefordPoints(currentScore, holePar, currentHole.handicap, handicapOf(playerId)) : null;
    const round = roundStats(holes, scores[playerId], handicapOf(playerId));
    const hasUnsaved = outbox.failedKeys.some(key => key.startsWith(playerKeyPrefix(playerId)));
    const isActive = !submitted && activePlayerId === playerId;
    const pickup = () => setScoreAndClose(playerId, holeNumber, pickupScore(holePar || 4, currentHole.handicap, handicapOf(playerId)), true);

    return (
      <View key={playerId} style={[styles.playerRow, isActive && styles.playerRowActive]}>
        <View style={styles.playerTop}>
          <TouchableOpacity
            style={styles.playerInfo}
            onPress={() => !submitted && setActivePlayerId(isActive ? null : playerId)}
            activeOpacity={0.7}
            accessibilityLabel={`${playerName}, ${isActive ? 'scoring' : 'tap to score'}`}
          >
            <Text style={styles.playerName} numberOfLines={1}>{playerName}{isGuest(playerId) ? ' (guest)' : ''}</Text>
            <Text style={styles.playerMeta} numberOfLines={1}>{runningTotal(round)}</Text>
            {hasUnsaved && <Text style={styles.unsavedNote}>Not saved yet</Text>}
          </TouchableOpacity>
          <View style={styles.hcpBlock}>
            <TouchableOpacity
              style={styles.hcpChip}
              onPress={() => {
                setEditingHandicap(playerId);
                setHandicapText(handicap !== undefined ? String(handicap) : '');
              }}
              accessibilityLabel={`Course handicap for ${playerName}`}
            >
              <Text style={styles.hcpChipText}>{handicap !== undefined ? `HCP ${handicap}` : 'Set HCP'}</Text>
            </TouchableOpacity>
            {/* Handicap strokes this player gets on this hole */}
            {strokesThisHole > 0 && (
              <Text style={styles.strokes}>{strokesThisHole} stroke{strokesThisHole > 1 ? 's' : ''}</Text>
            )}
          </View>

          {submitted ? (
            <View style={styles.scoreSlot}>
              {currentScore !== undefined && holePar ? <ScoreMark score={currentScore} par={holePar} size={44} suffix={pickedUp ? '*' : ''} /> : <Text style={styles.scoreEmpty}>–</Text>}
            </View>
          ) : (
            <View style={styles.stepper}>
              <TouchableOpacity
                style={styles.stepMinus}
                onPress={() => stepScore(playerId, holeNumber, currentScore, holePar || 4, -1)}
                accessibilityLabel={`One less for ${playerName}`}
              >
                <Icon name="minus" size={18} color={colors.green} />
              </TouchableOpacity>
              <View style={styles.scoreSlot}>
                {currentScore !== undefined && holePar
                  ? <ScoreMark score={currentScore} par={holePar} size={44} suffix={pickedUp ? '*' : ''} />
                  : <Text style={styles.scoreEmpty}>{currentScore ?? '–'}</Text>}
              </View>
              {/* Hold to pick up, same as the Pick up button */}
              <TouchableOpacity
                style={styles.stepPlus}
                onPress={() => stepScore(playerId, holeNumber, currentScore, holePar || 4, 1)}
                onLongPress={pickup}
                delayLongPress={500}
                accessibilityLabel={`One more for ${playerName}`}
                accessibilityHint="Hold to pick up"
              >
                <Icon name="plus" size={18} color={colors.cream} />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {isActive && (
          <View style={styles.activeArea}>
            {!!holePar && (
              <View style={styles.quickRow}>
                {QUICK_SCORES.map(({ diff, label }) => {
                  const value = holePar + diff;
                  const selected = currentScore === value && !pickedUp;
                  return (
                    <TouchableOpacity
                      key={label}
                      style={[styles.quickBtn, selected && styles.quickBtnSelected]}
                      onPress={() => setScoreAndClose(playerId, holeNumber, value)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.quickValue, selected && styles.quickTextSelected]}>{value}</Text>
                      <Text style={[styles.quickLabel, selected && styles.quickTextSelected]}>{label}</Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity style={[styles.quickBtn, pickedUp && styles.quickBtnSelected]} onPress={pickup} activeOpacity={0.7}>
                  <Text style={[styles.quickValue, pickedUp && styles.quickTextSelected]}>P/U</Text>
                  <Text style={[styles.quickLabel, pickedUp && styles.quickTextSelected]}>Pick up</Text>
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.activeFoot}>
              <Text style={styles.activeInfo}>
                {currentScore !== undefined
                  ? `${pickedUp ? 'Picked up' : look?.label} · ${points} ${points === 1 ? 'pt' : 'pts'}`
                  : 'Hold + to pick up'}
              </Text>
              {currentScore !== undefined && (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={() => setScore(playerId, holeNumber, null)}
                  accessibilityLabel={`Clear ${playerName}'s score for this hole`}
                >
                  <Text style={styles.clearBtnText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
      </View>
    );
  };

  const modes: { key: Mode; label: string }[] = [
    { key: 'hole', label: 'Hole' },
    { key: 'round', label: 'Whole round' },
    ...(scorecard.sideGame ? [{ key: 'sideGame' as Mode, label: 'Side game' }] : []),
  ];

  return (
    <View style={styles.container}>
      <SaveStatusBanner />
      <ScrollView contentContainerStyle={styles.content}>

        <View style={[styles.header, stripes]}>
          <View style={styles.headerTop}>
            <HeaderButton icon="chevron-left" onPress={() => navigation.goBack()} accessibilityLabel="Back" />
            <View style={styles.headerCourse}>
              <Text style={styles.headerCourseName} numberOfLines={1}>{course.name}</Text>
              <Text style={styles.headerCourseSub} numberOfLines={1}>{tournamentName}{tee?.name ? ` · ${tee.name} tees` : ''}</Text>
            </View>
            <HeaderButton
              icon="bar-chart-2"
              onPress={() => navigation.navigate('RoundLeaderboard', { tournamentId, course, tournamentName })}
              accessibilityLabel="Round leaderboard"
            />
          </View>
          {mode === 'hole' && (
            <View style={styles.holeHero}>
              <View style={styles.holeTitle}>
                <Text style={styles.holeBig}>Hole {holeNumber}</Text>
                <Text style={styles.holeOf}>of {holes.length}</Text>
              </View>
              <View style={styles.holeFacts}>
                <View style={styles.holeFact}><Text style={styles.holeFactLabel}>PAR</Text><Text style={styles.holeFactValue}>{holePar || '–'}</Text></View>
                {holeSI > 0 && <View style={styles.holeFact}><Text style={styles.holeFactLabel}>SI</Text><Text style={styles.holeFactValue}>{holeSI}</Text></View>}
                {!!holeYardage && <View style={styles.holeFact}><Text style={styles.holeFactLabel}>YDS</Text><Text style={styles.holeFactValue}>{holeYardage}</Text></View>}
              </View>
            </View>
          )}
          {mode !== 'hole' && (
            <View style={styles.holeHero}>
              <Text style={styles.holeBig}>{mode === 'round' ? 'Whole round' : 'Side game'}</Text>
            </View>
          )}
        </View>

        <View style={styles.toolbar}>
          <View style={styles.segment}>
            {modes.map(m => (
              <TouchableOpacity
                key={m.key}
                style={[styles.segmentItem, mode === m.key && styles.segmentItemActive]}
                onPress={() => setMode(m.key)}
                activeOpacity={0.8}
              >
                <Text style={[styles.segmentText, mode === m.key && styles.segmentTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {canEditGroup && (
            <TouchableOpacity style={styles.editGroupBtn} onPress={openEdit} accessibilityLabel="Edit group" activeOpacity={0.7}>
              <Icon name="users" size={16} color={colors.brass} />
              <Text style={styles.editGroupText}>Edit</Text>
            </TouchableOpacity>
          )}
        </View>

        {mode === 'hole' && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.holeStrip}>
              {holes.map((hole: any, i: number) => {
                const hNum = holeNumberOf(hole, i);
                const allScored = playerIds.every((pid: string) => isScored(scores[pid]?.[hNum]));
                const isCurrent = i === currentHoleIndex;
                return (
                  <TouchableOpacity
                    key={i}
                    onPress={() => goToHole(i)}
                    accessibilityLabel={`Hole ${hNum}${allScored ? ', scored' : ''}`}
                    style={[styles.holeDot, allScored && styles.holeDotDone, isCurrent && styles.holeDotCurrent]}
                  >
                    <Text style={[styles.holeDotText, allScored && !isCurrent && styles.holeDotTextDone, isCurrent && styles.holeDotTextCurrent]}>{hNum}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {submitted && (
              <View style={styles.submittedBanner}>
                <Icon name="check-circle" size={20} color={colors.brassLight} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.submittedTitle}>Scorecard submitted</Text>
                  <Text style={styles.submittedSub}>Scores are locked. Re-open it below to change them.</Text>
                </View>
              </View>
            )}

            {!submitted && !activePlayerId && (
              <Text style={styles.tapHint}>Tap a name for quick scores · hold + to pick up</Text>
            )}
            <View style={styles.players}>
              {playerIds.map(renderPlayer)}
            </View>
          </>
        )}

        {mode === 'round' && (
          <View style={styles.roundWrap}>
            <RoundCard
              holes={holes}
              rows={playerIds.map(id => ({ id, name: nameOf(id), scores: scores[id] }))}
              currentHoleIndex={currentHoleIndex}
              onHolePress={goToHole}
            />
            <Text style={styles.roundHint}>Tap a hole number to score it.</Text>
          </View>
        )}

        {mode === 'sideGame' && scorecard.sideGame && renderSideGame()}

        {/* Submit / Edit Scorecard — any scorecard player */}
        {mode !== 'sideGame' && (playerIds.includes(user?.id) || scorecard.createdBy === user?.id) && (
          <View style={styles.submitSection}>
            {submitted ? (
              <TouchableOpacity
                style={[styles.secondaryBtn, isSubmitting && styles.disabled]}
                onPress={handleUnsubmit}
                disabled={isSubmitting}
                activeOpacity={0.8}
              >
                <Text style={styles.secondaryBtnText}>{isSubmitting ? 'Updating...' : 'Re-open to edit scores'}</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.secondaryBtn, isSubmitting && styles.disabled]}
                onPress={handleSubmitScorecard}
                disabled={isSubmitting}
                activeOpacity={0.8}
              >
                <Text style={styles.secondaryBtnText}>{isSubmitting ? 'Submitting...' : 'Submit scorecard'}</Text>
              </TouchableOpacity>
            )}
            {!!submitError && <Text style={styles.errorNote}>{submitError}</Text>}
          </View>
        )}
      </ScrollView>

      {/* Hole navigation, kept at the bottom of the screen within thumb reach */}
      {mode === 'hole' && (
        <View style={styles.bottomBar}>
          <TouchableOpacity
            style={[styles.navBtn, styles.navBtnPrev, isFirstHole && styles.disabled]}
            onPress={() => goToHole(Math.max(0, currentHoleIndex - 1))}
            disabled={isFirstHole}
          >
            <Text style={styles.navBtnPrevText}>‹ Prev</Text>
          </TouchableOpacity>
          <Text style={styles.bottomInfo}>{scoredCount} of {playerIds.length} scored</Text>
          <TouchableOpacity
            style={[styles.navBtn, currentHoleDone && !isLastHole && styles.navBtnReady, isLastHole && styles.disabled]}
            onPress={() => goToHole(Math.min(holes.length - 1, currentHoleIndex + 1))}
            disabled={isLastHole}
          >
            <Text style={styles.navBtnText}>
              {isLastHole ? 'Last hole' : `Hole ${holeNumberOf(holes[currentHoleIndex + 1], currentHoleIndex + 1)} ›`}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Handicap Modal */}
      <Modal visible={editingHandicap !== null} transparent animationType="fade" onRequestClose={() => setEditingHandicap(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <Text style={styles.modalTitle}>Course handicap</Text>
            <Text style={styles.modalSubtitle}>{editingHandicap ? nameOf(editingHandicap) : ''}</Text>
            <TextInput
              style={styles.handicapInput}
              value={handicapText}
              onChangeText={setHandicapText}
              keyboardType="numeric"
              placeholder="0–54"
              placeholderTextColor={colors.placeholder}
              maxLength={2}
              autoFocus
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={styles.modalCancel} onPress={() => setEditingHandicap(null)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalSave}
                onPress={() => {
                  const val = parseInt(handicapText);
                  if (!isNaN(val) && val >= 0 && val <= 54 && editingHandicap) {
                    saveHandicap(editingHandicap, val);
                  }
                  setEditingHandicap(null);
                }}
              >
                <Text style={styles.modalSaveText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit group: players, guests and side game */}
      <Modal visible={showEdit} transparent animationType="slide" onRequestClose={() => setShowEdit(false)}>
        <View style={styles.sheetOverlay}>
          <View style={styles.sheet}>
            <ScrollView contentContainerStyle={styles.sheetContent}>
              <Text style={styles.modalTitle}>Edit group</Text>
              <Text style={styles.sheetNote}>Removing someone keeps the scores they've entered.</Text>

              <Text style={styles.sheetLabel}>PLAYERS</Text>
              {tournamentPlayers.map(player => {
                const selected = draftPlayerIds.includes(player.id);
                return (
                  <TouchableOpacity
                    key={player.id}
                    style={[styles.checkRow, selected && styles.checkRowSelected]}
                    onPress={() => setDraftPlayerIds(prev => selected ? prev.filter(id => id !== player.id) : [...prev, player.id])}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.checkBox, selected && styles.checkBoxSelected]}>
                      {selected && <Icon name="check" size={14} color={colors.cream} />}
                    </View>
                    <Text style={styles.checkText}>{player.username}{player.id === user?.id ? ' (you)' : ''}</Text>
                  </TouchableOpacity>
                );
              })}

              <Text style={styles.sheetLabel}>GUESTS</Text>
              {draftGuests.map(guest => (
                <View key={guest.id} style={styles.guestRow}>
                  <Text style={styles.checkText}>{guest.name}</Text>
                  <TouchableOpacity
                    style={styles.guestRemove}
                    onPress={() => setDraftGuests(prev => prev.filter(g => g.id !== guest.id))}
                    accessibilityLabel={`Remove ${guest.name}`}
                  >
                    <Icon name="x" size={18} color={colors.muted} />
                  </TouchableOpacity>
                </View>
              ))}
              <View style={styles.guestAdd}>
                <TextInput
                  style={styles.guestInput}
                  placeholder="Guest name"
                  placeholderTextColor={colors.placeholder}
                  value={draftGuestName}
                  onChangeText={setDraftGuestName}
                  onSubmitEditing={addDraftGuest}
                  maxLength={40}
                />
                <TouchableOpacity style={[styles.guestAddBtn, !draftGuestName.trim() && styles.disabled]} onPress={addDraftGuest} disabled={!draftGuestName.trim()}>
                  <Text style={styles.guestAddText}>Add</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.sheetLabel}>SIDE GAME</Text>
              <View style={styles.choiceGrid}>
                {([['none', 'None'], ['topX', 'Best scores'], ['team', 'Teams'], ['match', 'Match play']] as const).map(([key, label]) => (
                  <TouchableOpacity
                    key={key}
                    style={[styles.choice, styles.choiceHalf, draftSideGame === key && styles.choiceSelected]}
                    onPress={() => chooseSideGame(key)}
                  >
                    <Text style={[styles.choiceText, draftSideGame === key && styles.choiceTextSelected]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {draftSideGame === 'topX' && (
                <View style={styles.sideGameOptions}>
                  <Text style={styles.sheetNote}>Add up the best scores on each hole:</Text>
                  <View style={styles.choiceRow}>
                    {([1, 2, 3] as const).map(x => (
                      <TouchableOpacity key={x} style={[styles.choice, draftTopX === x && styles.choiceSelected]} onPress={() => setDraftTopX(x)}>
                        <Text style={[styles.choiceText, draftTopX === x && styles.choiceTextSelected]}>Best {x}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}
              {(draftSideGame === 'team' || draftSideGame === 'match') && (
                <View style={styles.sideGameOptions}>
                  {draftSideGame === 'match' && (
                    <>
                      <Text style={styles.sheetNote}>One a side for a singles match, two a side for better ball. Anyone "Out" isn't in the match.</Text>
                      <Text style={styles.allowanceLabel}>HANDICAP ALLOWANCE</Text>
                      <View style={styles.choiceRow}>
                        {MATCH_ALLOWANCES.map(pct => (
                          <TouchableOpacity key={pct} style={[styles.choice, draftAllowance === pct && styles.choiceSelected]} onPress={() => setDraftAllowance(pct)}>
                            <Text style={[styles.choiceText, draftAllowance === pct && styles.choiceTextSelected]}>{pct}%</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                      <Text style={styles.sheetNote}>90% is usual for better ball. Strokes are then the difference from the lowest in the match.</Text>
                    </>
                  )}
                  {draftMemberIds.map(id => {
                    const side = draftTeams[id] ?? 0;
                    const options = draftSideGame === 'match' ? ([0, 1, -1] as const) : ([0, 1] as const);
                    return (
                      <View key={id} style={styles.teamRow}>
                        <Text style={[styles.checkText, { flex: 1 }]} numberOfLines={1}>{draftName(id)}</Text>
                        {options.map(team => (
                          <TouchableOpacity
                            key={team}
                            style={[styles.teamChip, side === team && styles.choiceSelected]}
                            onPress={() => setDraftTeams(prev => ({ ...prev, [id]: team }))}
                          >
                            <Text style={[styles.choiceText, side === team && styles.choiceTextSelected]}>
                              {team === -1 ? 'Out' : `${draftSideGame === 'match' ? 'Side' : 'Team'} ${team === 0 ? 'A' : 'B'}`}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    );
                  })}
                </View>
              )}
              {draftSideGame !== 'none' && (
                <Text style={styles.sheetNote}>Holes already played count too.</Text>
              )}

              {!!editError && <Text style={styles.errorNote}>{editError}</Text>}
              <View style={styles.modalButtons}>
                <TouchableOpacity style={styles.modalCancel} onPress={() => setShowEdit(false)}>
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalSave, isSavingEdit && styles.disabled]} onPress={saveEdit} disabled={isSavingEdit}>
                  <Text style={styles.modalSaveText}>{isSavingEdit ? 'Saving...' : 'Save'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  errorText: {
    padding: 20,
    color: colors.muted,
    textAlign: 'center',
  },
  disabled: {
    opacity: 0.4,
  },

  // Header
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

  // Toolbar: view switch + edit
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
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

  // Hole strip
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

  // Players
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
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  stepMinus: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPlus: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreSlot: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreEmpty: {
    fontFamily: fonts.display,
    fontSize: 28,
    color: colors.placeholder,
  },
  activeArea: {
    marginTop: 12,
    gap: 8,
  },
  quickRow: {
    flexDirection: 'row',
    gap: 6,
  },
  quickBtn: {
    flex: 1,
    minHeight: 52,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSunk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickBtnSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  quickValue: {
    fontFamily: fonts.display,
    fontSize: 21,
    fontWeight: '600',
    color: colors.ink,
    lineHeight: 24,
  },
  quickLabel: {
    fontSize: 10,
    color: colors.muted,
  },
  quickTextSelected: {
    color: colors.cream,
  },
  activeFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 36,
  },
  activeInfo: {
    fontSize: 13,
    color: colors.muted,
  },
  clearBtn: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  clearBtnText: {
    fontSize: 13,
    color: colors.muted,
    textDecorationLine: 'underline',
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

  // Whole round
  roundWrap: {
    padding: 12,
  },
  roundHint: {
    fontSize: 12,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 8,
  },

  // Side game
  panel: {
    padding: 12,
    gap: 10,
  },
  panelTitle: {
    fontFamily: fonts.display,
    fontSize: 26,
    fontWeight: '600',
    color: colors.ink,
    paddingHorizontal: 4,
  },
  panelSub: {
    fontSize: 13,
    color: colors.muted,
    paddingHorizontal: 4,
  },
  teamTotals: {
    flexDirection: 'row',
    gap: 10,
  },
  teamTotal: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  teamTotalLeading: {
    borderColor: colors.brass,
    borderWidth: 2,
    padding: 13,
  },
  teamNames: {
    fontSize: 13,
    color: colors.muted,
  },
  teamScore: {
    fontFamily: fonts.display,
    fontSize: 36,
    fontWeight: '600',
    color: colors.ink,
  },
  table: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  tableHead: {
    minHeight: 36,
    borderBottomColor: colors.border,
  },
  tableHeadText: {
    fontSize: 11,
    letterSpacing: 1.2,
    fontWeight: '600',
    color: colors.muted,
  },
  tableNum: {
    flex: 1,
    textAlign: 'right',
  },
  tableText: {
    fontSize: 15,
    color: colors.ink,
  },
  tableMuted: {
    fontSize: 14,
    color: colors.muted,
  },
  tableNumText: {
    fontFamily: fonts.display,
    fontSize: 19,
    fontWeight: '600',
    color: colors.muted,
  },
  tableStrong: {
    color: colors.ink,
  },

  // Submit
  submitSection: {
    padding: 16,
    paddingTop: 18,
  },
  secondaryBtn: {
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: colors.green,
    fontWeight: '600',
    fontSize: 15,
  },
  errorNote: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 10,
  },

  // Bottom hole bar
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  navBtn: {
    minHeight: 50,
    minWidth: 104,
    paddingHorizontal: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnPrev: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: colors.green,
  },
  navBtnReady: {
    backgroundColor: colors.brass,
  },
  navBtnText: {
    color: colors.cream,
    fontWeight: '600',
    fontSize: 15,
  },
  navBtnPrevText: {
    color: colors.green,
    fontWeight: '600',
    fontSize: 15,
  },
  bottomInfo: {
    flex: 1,
    textAlign: 'center',
    fontSize: 13,
    color: colors.muted,
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 24,
    width: '84%',
    maxWidth: 340,
  },
  modalTitle: {
    fontFamily: fonts.display,
    fontSize: 28,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'center',
  },
  modalSubtitle: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 16,
  },
  handicapInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    padding: 14,
    fontSize: 28,
    fontFamily: fonts.display,
    textAlign: 'center',
    marginBottom: 20,
    backgroundColor: colors.ground,
    color: colors.ink,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  modalCancel: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    color: colors.muted,
    fontWeight: '600',
    fontSize: 15,
  },
  modalSave: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSaveText: {
    color: colors.cream,
    fontWeight: '600',
    fontSize: 15,
  },
  sheetOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    width: '100%',
    maxWidth: 720,
    maxHeight: '88%',
  },
  sheetContent: {
    padding: 22,
    paddingBottom: 28,
  },
  sheetNote: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  sheetLabel: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 22,
    marginBottom: 8,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.hairline,
    marginBottom: 6,
  },
  checkRowSelected: {
    borderColor: colors.green,
    backgroundColor: colors.greenSoft,
  },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  checkText: {
    fontSize: 15,
    color: colors.ink,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingLeft: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  guestRemove: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestAdd: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  guestInput: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    fontSize: 15,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.ground,
  },
  guestAddBtn: {
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: radius.pill,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestAddText: {
    color: colors.cream,
    fontWeight: '600',
    fontSize: 14,
  },
  choiceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  choice: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  choiceSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  choiceText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  choiceTextSelected: {
    color: colors.cream,
  },
  allowanceLabel: {
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 10,
  },
  choiceGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  choiceHalf: {
    flexBasis: '46%',
    flexGrow: 1,
  },
  matchCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    gap: 12,
  },
  matchStatus: {
    fontFamily: fonts.display,
    fontSize: 26,
    fontWeight: '600',
    color: colors.green,
    textAlign: 'center',
  },
  teamLabel: {
    fontSize: 10,
    letterSpacing: 1.8,
    fontWeight: '600',
    color: colors.brass,
    marginBottom: 2,
  },
  matchCol: {
    width: 64,
    textAlign: 'right',
  },
  matchCell: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.ink,
  },
  sideGameOptions: {
    marginTop: 12,
    gap: 8,
  },
  teamRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  teamChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
