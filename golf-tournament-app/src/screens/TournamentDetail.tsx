import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Modal } from 'react-native';
import { AppNavigation, AppRoute } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { showAlert, confirmAction } from '../utils/notify';
import { playerStandings, formatAverage, TOP_ROUNDS } from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  route: AppRoute;
  user?: any;
  sessionToken?: string;
};

type Course = {
  id: string;
  name: string;
  location: string;
  totalPar: number;
  holes: any[];
  tees: any[];
  url: string;
};

function ActiveScorecardsSection({ activeScorecards, courses, tournament, tournamentId, tournamentName, navigation, onDelete, canDelete }: any) {
  const [expanded, setExpanded] = useState(true);
  return (
    <View style={activeStyles.section}>
      <TouchableOpacity style={activeStyles.header} onPress={() => setExpanded(v => !v)} activeOpacity={0.7}>
        <Text style={activeStyles.title}>ACTIVE SCORECARDS ({activeScorecards.length})</Text>
        <Text style={activeStyles.arrow}>{expanded ? '▲' : '▼'}</Text>
      </TouchableOpacity>
      {expanded && activeScorecards.map((sc: any) => {
        const course = courses.find((c: Course) => c.id === sc.courseId);
        const scTeeIndex = tournament?.courseSettings?.[sc.courseId]?.selectedTeeIndex || 0;
        return (
          <View key={sc.id} style={activeStyles.card}>
            <TouchableOpacity
              style={activeStyles.cardMain}
              onPress={() => navigation.navigate('GroupScorecard', {
                scorecard: sc,
                course: course || { id: sc.courseId, name: sc.courseName, holes: [], tees: [] },
                tournamentId: tournament?.id || tournamentId,
                tournamentName,
                selectedTeeIndex: scTeeIndex,
              })}
              activeOpacity={0.7}
            >
              <View style={activeStyles.cardAccent} />
              <View style={activeStyles.cardContent}>
                <Text style={activeStyles.courseName}>{sc.courseName}</Text>
                <Text style={activeStyles.players} numberOfLines={1}>
                  {Object.values(sc.playerNames).join(', ')}
                </Text>
                <Text style={activeStyles.meta}>{sc.playerIds.length} players · by {sc.createdByName}</Text>
              </View>
              <Text style={activeStyles.chevron}>›</Text>
            </TouchableOpacity>
            {canDelete(sc) && (
              <TouchableOpacity
                style={activeStyles.deleteButton}
                onPress={() => onDelete(sc.id)}
                activeOpacity={0.7}
                accessibilityLabel="Delete scorecard"
              >
                <Text style={activeStyles.deleteButtonText}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </View>
  );
}

const activeStyles = StyleSheet.create({
  section: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  title: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2d9e5f',
    letterSpacing: 2,
  },
  arrow: {
    fontSize: 11,
    color: '#2d9e5f',
  },
  card: {
    backgroundColor: 'white',
    borderRadius: 6,
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'stretch',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    overflow: 'hidden',
  },
  cardMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardAccent: {
    width: 3,
    alignSelf: 'stretch',
    backgroundColor: '#2d9e5f',
  },
  cardContent: {
    flex: 1,
    padding: 16,
  },
  courseName: {
    fontSize: 15,
    fontWeight: '500',
    color: '#1a2e1b',
    marginBottom: 4,
  },
  players: {
    fontSize: 13,
    color: '#555',
    marginBottom: 3,
  },
  meta: {
    fontSize: 12,
    color: '#666',
  },
  chevron: {
    fontSize: 20,
    color: '#888',
    paddingRight: 12,
  },
  deleteButton: {
    minWidth: 48,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(0,0,0,0.06)',
  },
  deleteButtonText: {
    fontSize: 16,
    color: '#888',
  },
});

export default function TournamentDetail({ navigation, route, user, sessionToken }: Props) {
  // justCreated: arriving straight from New Tournament, so prompt for courses and sharing
  const { tournamentName: initialTournamentName, tournamentId, justCreated } = route.params;
  const [courses, setCourses] = useState<Course[]>([]);
  const [showAddCourseModal, setShowAddCourseModal] = useState(false);
  const [courseUrl, setCourseUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [tournament, setTournament] = useState<any>(null);
  const [isLoadingTournament, setIsLoadingTournament] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [addCourseMode, setAddCourseMode] = useState<'url' | 'manual'>('url');
  const [manualCourseName, setManualCourseName] = useState('');
  const [manualHoleCount, setManualHoleCount] = useState<9 | 18>(18);
  const [addCourseError, setAddCourseError] = useState('');
  const [shareMessage, setShareMessage] = useState('');
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [editHoles, setEditHoles] = useState<any[]>([]);
  const [showScorecardModal, setShowScorecardModal] = useState(false);
  const [scorecardModalCourse, setScorecardModalCourse] = useState<Course | null>(null);
  const [scorecardSelectedPlayers, setScorecardSelectedPlayers] = useState<string[]>([]);
  const [scorecardModalStep, setScorecardModalStep] = useState<'players' | 'guests' | 'sideGame'>('players');
  const [guestPlayers, setGuestPlayers] = useState<{id: string, name: string}[]>([]);
  const [guestNameInput, setGuestNameInput] = useState('');
  const [sideGameType, setSideGameType] = useState<'none' | 'topX' | 'team'>('none');
  const [topXValue, setTopXValue] = useState<1 | 2 | 3>(1);
  const [teamAssignments, setTeamAssignments] = useState<{[playerId: string]: 0 | 1}>({});
  const [coursesExpanded, setCoursesExpanded] = useState(false);
  const [showEndModal, setShowEndModal] = useState(false);
  const [endEmail, setEndEmail] = useState('');
  const [isEnding, setIsEnding] = useState(false);
  const [endResult, setEndResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [series, setSeries] = useState<{ seasons: any[]; pastPlayers: any[]; pastCourses: any[] } | null>(null);
  const [showRenewModal, setShowRenewModal] = useState(false);
  const [renewName, setRenewName] = useState('');
  const [isRenewing, setIsRenewing] = useState(false);
  const [renewError, setRenewError] = useState('');
  const [showPastPlayersModal, setShowPastPlayersModal] = useState(false);
  const [selectedPastPlayers, setSelectedPastPlayers] = useState<string[]>([]);
  const [isAddingPlayers, setIsAddingPlayers] = useState(false);
  const [pastPlayersError, setPastPlayersError] = useState('');
  const [copyingCourseId, setCopyingCourseId] = useState<string | null>(null);
  const [copyCourseError, setCopyCourseError] = useState('');

  // Opening from an emailed link only passes the ID, so fall back to the loaded name
  const tournamentName = tournament?.name || initialTournamentName || '';
  const isCompleted = tournament?.status === 'completed';
  const isCreator = !!tournament && tournament.createdBy === user?.id;
  const isLatestSeason = !!series && series.seasons[series.seasons.length - 1]?.id === tournament?.id;

  // Load existing tournament data when component mounts
  useEffect(() => {
    if (tournamentId && user && sessionToken) {
      loadTournamentData();
      loadSeries();
    }
  }, [tournamentId, user, sessionToken]);

  // Seasons of this tournament, and the players and courses from its other seasons that can be re-added
  const loadSeries = async () => {
    try {
      const response = await fetch(API_ENDPOINTS.tournamentSeries(tournamentId), {
        headers: { 'Authorization': `Bearer ${sessionToken}` },
      });
      const data = await response.json();
      if (data.success) setSeries(data);
    } catch (error) {
      console.error('Error loading seasons:', error);
    }
  };

  const loadTournamentData = async () => {
    setIsLoadingTournament(true);
    try {
      const response = await fetch(API_ENDPOINTS.tournamentDetail(tournamentId), {
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
        },
      });

      const data = await response.json();

      if (data.success) {
        setTournament(data.tournament);
        setCourses(data.tournament.courses || []);
        setLoadError('');
        // Nothing to collapse yet, so show the prompt to add a course
        if ((data.tournament.courses || []).length === 0) setCoursesExpanded(true);
      } else {
        setLoadError(data.error || 'Failed to load tournament data');
      }
    } catch (error) {
      console.error('Error loading tournament:', error);
      setLoadError('Could not reach the server. Check your connection and try again.');
    } finally {
      setIsLoadingTournament(false);
    }
  };

  // Saves a course to the tournament and returns the saved copy (which has the server's id), or null
  const saveNewCourse = async (course: any): Promise<Course | null> => {
    const response = await fetch(API_ENDPOINTS.addCourse(tournament.id), {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${sessionToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ course }),
    });
    const data = await response.json();
    if (!data.success) {
      setAddCourseError(data.error || 'Failed to save course to tournament');
      return null;
    }
    setTournament(data.tournament);
    setCourses(data.tournament.courses);
    setCoursesExpanded(true);
    return data.tournament.courses[data.tournament.courses.length - 1];
  };

  const addCourse = async () => {
    if (!courseUrl.trim() || !tournament) return;

    setIsLoading(true);
    setAddCourseError('');
    try {
      // Scrape the course data from the URL
      const scrapeResponse = await fetch(API_ENDPOINTS.golfScrape, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: courseUrl.trim() }),
      });

      const scrapeData = await scrapeResponse.json();

      if (scrapeData.success) {
        const saved = await saveNewCourse({
          name: scrapeData.course.name,
          location: scrapeData.course.location,
          holes: scrapeData.course.holes,
          tees: scrapeData.course.tees,
          url: courseUrl.trim()
        });
        if (saved) closeAddCourseModal();
      } else {
        const msg = scrapeData.message || scrapeData.error || '';
        setAddCourseError(msg.startsWith('BOT_PROTECTION:')
          ? "That site blocks automatic reading, so its scorecard can't be fetched. Try the course's page on another site, or enter the scorecard yourself."
          : `Couldn't read a scorecard from that page. ${msg}`.trim());
      }
    } catch (error) {
      console.error('Error adding course:', error);
      setAddCourseError('Failed to connect to server. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // For courses no site has a readable scorecard for: start with par 4s, then fill in pars and SIs
  const addManualCourse = async () => {
    const name = manualCourseName.trim();
    if (!name || !tournament) return;

    setIsLoading(true);
    setAddCourseError('');
    try {
      const holes = Array.from({ length: manualHoleCount }, (_, i) => ({ number: i + 1, par: 4, handicap: null }));
      const saved = await saveNewCourse({ name, location: '', holes, tees: [], url: '' });
      if (saved) {
        closeAddCourseModal();
        openEditModal(saved);
      }
    } catch (error) {
      setAddCourseError('Failed to connect to server. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const closeAddCourseModal = () => {
    setShowAddCourseModal(false);
    setCourseUrl('');
    setManualCourseName('');
    setAddCourseMode('url');
    setAddCourseError('');
  };

  const removeCourse = (courseId: string) => {
    confirmAction('Remove this course from the tournament?', async () => {
      try {
        const response = await fetch(API_ENDPOINTS.removeCourse(tournament.id, courseId), {
          method: 'DELETE',
          headers: {
            'Authorization': `Bearer ${sessionToken}`,
          },
        });

        const data = await response.json();

        if (data.success) {
          setTournament(data.tournament);
          setCourses(data.tournament.courses);
        } else {
          showAlert('Could not remove the course', data.error || 'Please try again.');
        }
      } catch (error) {
        console.error('Error removing course:', error);
        showAlert('Could not remove the course', 'Failed to connect to server. Please try again.');
      }
    }, 'Remove');
  };

  const setTeeSelection = async (courseId: string, teeIndex: number) => {
    if (!tournament) return;

    try {
      const response = await fetch(API_ENDPOINTS.setTee(tournament.id, courseId), {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ selectedTeeIndex: teeIndex }),
      });

      const data = await response.json();

      if (data.success) {
        setTournament(data.tournament);
      } else {
        showAlert('Could not change the tee', data.error || 'Please try again.');
      }
    } catch (error) {
      console.error('Set tee selection error:', error);
      showAlert('Could not change the tee', 'Failed to connect to server. Please try again.');
    }
  };

  const moveCourse = async (courseId: string, direction: 'up' | 'down') => {
    if (!tournament) return;
    const currentIndex = courses.findIndex(c => c.id === courseId);
    if (currentIndex === -1) return;

    const newIndex = direction === 'up' ? currentIndex - 1 : currentIndex + 1;
    if (newIndex < 0 || newIndex >= courses.length) return;

    // Create new array with moved course
    const newCourses = [...courses];
    const [movedCourse] = newCourses.splice(currentIndex, 1);
    newCourses.splice(newIndex, 0, movedCourse);

    setCourses(newCourses);

    try {
      const response = await fetch(API_ENDPOINTS.reorderCourses(tournament.id), {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ courseOrder: newCourses.map(course => course.id) }),
      });

      const result = await response.json();

      if (result.success) {
        setTournament(result.tournament);
        setCourses(result.tournament.courses);
      } else {
        loadTournamentData();
        showAlert('Could not save the course order', 'Reverting changes.');
      }
    } catch (error) {
      console.error('Error updating course order:', error);
      loadTournamentData();
      showAlert('Could not save the course order', 'Reverting changes.');
    }
  };

  const openEditModal = (course: Course) => {
    setEditingCourse(course);
    setEditHoles(course.holes.map(h => ({ ...h })));
  };

  const saveEditedCourse = async () => {
    if (!editingCourse) return;

    try {
      const response = await fetch(API_ENDPOINTS.updateCourse(tournament.id, editingCourse.id), {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ holes: editHoles }),
      });
      const data = await response.json();
      if (data.success) {
        setTournament(data.tournament);
        setCourses(data.tournament.courses);
      } else {
        showAlert('Could not save the course', data.error || 'Please try again.');
        return;
      }
    } catch (error) {
      showAlert('Could not save the course', 'Failed to connect to server.');
      return;
    }

    setEditingCourse(null);
    setEditHoles([]);
  };

  const resetScorecardModal = () => {
    setShowScorecardModal(false);
    setScorecardSelectedPlayers([]);
    setScorecardModalStep('players');
    setGuestPlayers([]);
    setGuestNameInput('');
    setSideGameType('none');
    setTopXValue(1);
    setTeamAssignments({});
  };

  const createScorecard = async () => {
    if (!scorecardModalCourse) return;
    const tid = tournament?.id || tournamentId;
    const sideGame = sideGameType === 'topX'
      ? { type: 'topX', x: topXValue }
      : sideGameType === 'team'
      ? { type: 'team', teamAssignments }
      : null;
    try {
      const response = await fetch(API_ENDPOINTS.createScorecard(tid), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${sessionToken}` },
        body: JSON.stringify({
          courseId: scorecardModalCourse.id,
          playerIds: scorecardSelectedPlayers,
          guestPlayers,
          sideGame,
        })
      });
      const data = await response.json();
      if (data.success) {
        setTournament(data.tournament);
        resetScorecardModal();
        const selectedTeeIndex = tournament?.courseSettings?.[scorecardModalCourse.id]?.selectedTeeIndex || 0;
        navigation.navigate('GroupScorecard', {
          scorecard: data.scorecard,
          course: scorecardModalCourse,
          tournamentId: tid,
          tournamentName,
          selectedTeeIndex
        });
      } else {
        showAlert('Could not create the scorecard', data.error || 'Please try again.');
      }
    } catch (error) {
      showAlert('Could not create the scorecard', 'Failed to connect to server. Please try again.');
    }
  };

  // The scorecard's creator and the tournament creator can delete it
  const canDeleteScorecard = (sc: any) => sc.createdBy === user?.id || tournament?.createdBy === user?.id;

  const deleteScorecardGroup = (scorecardId: string) => {
    const tid = tournament?.id || tournamentId;
    confirmAction('Delete this scorecard?', async () => {
      try {
        const response = await fetch(API_ENDPOINTS.deleteScorecard(tid, scorecardId), {
          method: 'DELETE',
          headers: { 'Authorization': `Bearer ${sessionToken}` }
        });
        const data = await response.json();
        if (data.success) setTournament(data.tournament);
        else showAlert('Could not delete the scorecard', data.error || 'Please try again.');
      } catch (error) {
        showAlert('Could not delete the scorecard', 'Failed to connect to server. Please try again.');
      }
    }, 'Delete');
  };

  // Shares a link that opens the tournament (after sign-in), using the phone's share sheet where there is one
  const shareTournament = async () => {
    const id = tournament?.id || tournamentId;
    const link = typeof window !== 'undefined' && window.location ? `${window.location.origin}/?tournament=${id}` : '';
    const text = `Join ${tournamentName} on Caddie. Tournament code: ${id}`;
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    try {
      if (nav?.share) {
        await nav.share({ title: tournamentName, text, url: link || undefined });
        return;
      }
      await nav.clipboard.writeText(link ? `${text}\n${link}` : text);
      setShareMessage('Invite link copied. Paste it into your group chat.');
    } catch (error: any) {
      if (error?.name === 'AbortError') return; // share sheet closed
      setShareMessage(`Share this code: ${id}${link ? `  or this link: ${link}` : ''}`);
    }
  };

  const endTournament = async () => {
    const tid = tournament?.id || tournamentId;
    const recipient = endEmail.trim();
    setIsEnding(true);
    setEndResult(null);
    try {
      const response = await fetch(API_ENDPOINTS.endTournament(tid), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: recipient }),
      });
      const data = await response.json();
      if (data.success) {
        setTournament(data.tournament);
        setEndResult(data.emailSent
          ? { ok: true, message: `Results sent to ${recipient}` }
          : { ok: false, message: `Tournament ended, but the email could not be sent: ${data.emailError}` });
      } else {
        setEndResult({ ok: false, message: data.error || 'Failed to end tournament' });
      }
    } catch (error) {
      setEndResult({ ok: false, message: 'Failed to connect to server. Please try again.' });
    } finally {
      setIsEnding(false);
    }
  };

  const closeEndModal = () => {
    setShowEndModal(false);
    setEndResult(null);
  };

  const openRenewModal = () => {
    // "LIT 2026" becomes "LIT 2027"; a name without a year is left for the creator to edit
    setRenewName(tournamentName.replace(/(.*)\b((?:19|20)\d{2})\b/, (_: string, before: string, year: string) => before + (Number(year) + 1)));
    setRenewError('');
    setShowRenewModal(true);
  };

  const renewTournament = async () => {
    setIsRenewing(true);
    setRenewError('');
    try {
      const response = await fetch(API_ENDPOINTS.renewTournament(tournament.id), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: renewName.trim() }),
      });
      const data = await response.json();
      if (data.success) {
        setShowRenewModal(false);
        navigation.navigate('TournamentDetail', {
          tournamentId: data.tournament.id,
          tournamentName: data.tournament.name,
          isExisting: true,
        });
      } else {
        setRenewError(data.error || 'Failed to renew tournament');
      }
    } catch (error) {
      setRenewError('Failed to connect to server. Please try again.');
    } finally {
      setIsRenewing(false);
    }
  };

  const closePastPlayersModal = () => {
    setShowPastPlayersModal(false);
    setSelectedPastPlayers([]);
    setPastPlayersError('');
  };

  const addPastPlayers = async () => {
    setIsAddingPlayers(true);
    setPastPlayersError('');
    try {
      const response = await fetch(API_ENDPOINTS.addPastPlayers(tournament.id), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerIds: selectedPastPlayers }),
      });
      const data = await response.json();
      if (data.success) {
        setTournament(data.tournament);
        closePastPlayersModal();
        loadSeries();
      } else {
        setPastPlayersError(data.error || 'Failed to add players');
      }
    } catch (error) {
      setPastPlayersError('Failed to connect to server. Please try again.');
    } finally {
      setIsAddingPlayers(false);
    }
  };

  const openAddCourseModal = () => {
    setCopyCourseError('');
    setAddCourseError('');
    setShowAddCourseModal(true);
    // Refresh, since courses may have been added or removed since the list was loaded
    if (tournament) loadSeries();
  };

  const copyPastCourse = async (pastCourse: any) => {
    setCopyingCourseId(pastCourse.courseId);
    setCopyCourseError('');
    try {
      const response = await fetch(API_ENDPOINTS.copyCourse(tournament.id), {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ tournamentId: pastCourse.tournamentId, courseId: pastCourse.courseId }),
      });
      const data = await response.json();
      if (data.success) {
        setTournament(data.tournament);
        setCourses(data.tournament.courses);
        setShowAddCourseModal(false);
        loadSeries();
      } else {
        setCopyCourseError(data.error || 'Failed to add course');
      }
    } catch (error) {
      setCopyCourseError('Failed to connect to server. Please try again.');
    } finally {
      setCopyingCourseId(null);
    }
  };

  const toggleScorecardPlayer = (playerId: string) => {
    setScorecardSelectedPlayers(prev =>
      prev.includes(playerId) ? prev.filter(id => id !== playerId) : [...prev, playerId]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>

      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>{tournamentName}</Text>
        <View style={styles.headerBadges}>
          <View style={styles.idBadge}>
            <Text style={styles.idBadgeText}>ID: {tournament?.id || tournamentId}</Text>
          </View>
          {isCompleted && (
            <View style={[styles.idBadge, styles.completedBadge]}>
              <Text style={[styles.idBadgeText, styles.completedBadgeText]}>COMPLETED</Text>
            </View>
          )}
        </View>
        {series && series.seasons.length > 1 && (
          <View style={styles.seasonRow}>
            {series.seasons.map((season: any) => {
              const isCurrent = season.id === tournament?.id;
              return (
                <TouchableOpacity
                  key={season.id}
                  style={[styles.seasonChip, isCurrent && styles.seasonChipCurrent]}
                  disabled={isCurrent}
                  onPress={() => navigation.navigate('TournamentDetail', {
                    tournamentId: season.id,
                    tournamentName: season.name,
                    isExisting: true,
                  })}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.seasonChipText, isCurrent && styles.seasonChipTextCurrent]}>{season.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </View>

      {!!loadError && (
        <View style={styles.loadErrorBox}>
          <Text style={styles.loadErrorText}>{loadError}</Text>
          <TouchableOpacity style={styles.loadErrorButton} onPress={loadTournamentData} activeOpacity={0.8}>
            <Text style={styles.loadErrorButtonText}>{isLoadingTournament ? 'Loading...' : 'Try again'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Straight after creating: the two things to do next */}
      {justCreated && tournament && (tournament.players || []).length <= 1 && (
        <View style={styles.welcomeBox}>
          <Text style={styles.welcomeTitle}>Tournament created</Text>
          <Text style={styles.welcomeText}>
            Add the courses you'll play, then invite your group. They join with the code {tournament.id} or the invite link.
          </Text>
          <TouchableOpacity style={styles.welcomeButton} onPress={shareTournament} activeOpacity={0.85}>
            <Text style={styles.welcomeButtonText}>Invite players</Text>
          </TouchableOpacity>
          {!!shareMessage && <Text style={styles.shareMessage}>{shareMessage}</Text>}
        </View>
      )}

      {/* Active Scorecards Section */}
      {tournament && (tournament.scorecards || []).filter((sc: any) => !sc.submitted).length > 0 && (() => {
        const activeScorecards = (tournament.scorecards || []).filter((sc: any) => !sc.submitted);
        return (
          <>
            <ActiveScorecardsSection
              activeScorecards={activeScorecards}
              courses={courses}
              tournament={tournament}
              tournamentId={tournamentId}
              tournamentName={tournamentName}
              navigation={navigation}
              onDelete={deleteScorecardGroup}
              canDelete={canDeleteScorecard}
            />
            <View style={styles.sectionDivider} />
          </>
        );
      })()}

      {/* Courses Section */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <TouchableOpacity
            style={styles.sectionToggle}
            onPress={() => setCoursesExpanded(v => !v)}
            activeOpacity={0.7}
          >
            <Text style={styles.sectionTitle}>COURSES ({courses.length})</Text>
            <Text style={styles.toggleArrow}>{coursesExpanded ? '▲' : '▼'}</Text>
          </TouchableOpacity>
          {!!tournament && courses.length > 0 && (
            <TouchableOpacity
              style={styles.addButton}
              onPress={openAddCourseModal}
            >
              <Text style={styles.addButtonText}>+ Add</Text>
            </TouchableOpacity>
          )}
        </View>

        {coursesExpanded && (isLoadingTournament ? (
          <View style={styles.emptyState}>
            <Text style={styles.loadingText}>Loading tournament data...</Text>
          </View>
        ) : courses.length === 0 ? (
          <View style={styles.emptyState}>
            <Text style={styles.emptyIcon}>⛳</Text>
            <Text style={styles.emptyText}>No courses added yet</Text>
            <Text style={styles.emptySubtext}>Add each course you'll play in this tournament</Text>
            {!!tournament && (
              <TouchableOpacity style={[styles.primaryButton, styles.emptyAddButton]} onPress={openAddCourseModal} activeOpacity={0.85}>
                <Text style={styles.primaryButtonText}>+ Add your first course</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : (
          courses.map((course, courseIndex) => {
            const selectedTeeIndex = tournament?.courseSettings?.[course.id]?.selectedTeeIndex || 0;
            const selectedTee = course.tees?.[selectedTeeIndex] || course.tees?.[0];

            return (
              <View key={course.id} style={styles.courseCard}>
                <View style={styles.courseAccent} />
                <View style={styles.courseCardContent}>

                  {/* Course Order Controls */}
                  {isCreator && courses.length > 1 && (
                    <View style={styles.orderControls}>
                      <TouchableOpacity
                        style={[styles.orderButton, courseIndex === 0 && styles.disabledOrderButton]}
                        onPress={() => moveCourse(course.id, 'up')}
                        disabled={courseIndex === 0}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.orderButtonText, courseIndex === 0 && styles.disabledOrderButtonText]}>↑</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.orderButton, courseIndex === courses.length - 1 && styles.disabledOrderButton]}
                        onPress={() => moveCourse(course.id, 'down')}
                        disabled={courseIndex === courses.length - 1}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.orderButtonText, courseIndex === courses.length - 1 && styles.disabledOrderButtonText]}>↓</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Course Info (tappable) */}
                  <TouchableOpacity
                    style={[styles.courseInfo, !(isCreator && courses.length > 1) && { paddingLeft: 0 }]}
                    onPress={() => navigation.navigate('CourseScorecard', {
                      course: course,
                      tournamentId: tournament?.id || tournamentId,
                      tournamentName: tournamentName,
                      selectedTeeIndex: selectedTeeIndex
                    })}
                  >
                    <Text style={styles.courseName}>{course.name}</Text>
                    <View style={styles.courseChips}>
                      <View style={styles.chip}>
                        <Text style={styles.chipText}>{course.holes.length} holes</Text>
                      </View>
                      <View style={styles.chip}>
                        <Text style={styles.chipText}>Par {course.totalPar}</Text>
                      </View>
                      {selectedTee && (
                        <View style={[styles.chip, styles.teeChip]}>
                          <Text style={[styles.chipText, styles.teeChipText]}>{selectedTee.name}</Text>
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>

                  {/* Tee Selection Buttons */}
                  {isCreator && course.tees && course.tees.length > 1 && (
                    <View style={styles.teeSelectionContainer}>
                      <Text style={styles.teeSelectionLabel}>Select Tee:</Text>
                      <View style={styles.teeButtonsRow}>
                        {course.tees.map((tee, index) => {
                          const isSelected = selectedTeeIndex === index;
                          return (
                            <TouchableOpacity
                              key={index}
                              style={[
                                styles.teeSelectionButton,
                                isSelected && styles.teeSelectionButtonSelected
                              ]}
                              onPress={() => setTeeSelection(course.id, index)}
                              activeOpacity={0.7}
                            >
                              <Text style={[
                                styles.teeSelectionButtonText,
                                isSelected && styles.teeSelectionButtonTextSelected
                              ]}>
                                {tee.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    </View>
                  )}

                  {/* Edit / Delete Course Buttons */}
                  {isCreator && (
                    <View style={styles.courseButtonRow}>
                      <TouchableOpacity
                        style={styles.editCourseButton}
                        onPress={() => openEditModal(course)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.editCourseButtonText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.deleteCourseButton}
                        onPress={() => removeCourse(course.id)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.deleteCourseButtonText}>Delete</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Existing Scorecards for this course */}
                  {(tournament?.scorecards || [])
                    .filter((sc: any) => sc.courseId === course.id)
                    .map((sc: any) => {
                      const scTeeIndex = tournament?.courseSettings?.[course.id]?.selectedTeeIndex || 0;
                      return (
                        <View key={sc.id} style={styles.scorecardRow}>
                          <TouchableOpacity
                            style={[styles.scorecardItem, sc.submitted && styles.scorecardItemSubmitted]}
                            onPress={() => navigation.navigate('GroupScorecard', {
                              scorecard: sc,
                              course,
                              tournamentId: tournament?.id || tournamentId,
                              tournamentName,
                              selectedTeeIndex: scTeeIndex
                            })}
                            activeOpacity={0.7}
                          >
                            <Text style={styles.scorecardIcon}>{sc.submitted ? '✅' : '📋'}</Text>
                            <View style={styles.scorecardInfo}>
                              <Text style={styles.scorecardPlayers} numberOfLines={1}>
                                {Object.values(sc.playerNames).join(', ')}
                              </Text>
                              <Text style={styles.scorecardMeta}>
                                {sc.playerIds.length} players · by {sc.createdByName}
                                {sc.submitted ? ' · Submitted' : ' · In progress'}
                              </Text>
                            </View>
                            {sc.submitted && (
                              <View style={styles.scorecardSubmittedBadge}>
                                <Text style={styles.scorecardSubmittedBadgeText}>✓</Text>
                              </View>
                            )}
                          </TouchableOpacity>
                          {canDeleteScorecard(sc) && (
                            <TouchableOpacity
                              style={styles.scorecardDeleteBtn}
                              onPress={() => deleteScorecardGroup(sc.id)}
                              activeOpacity={0.7}
                              accessibilityLabel="Delete scorecard"
                            >
                              <Text style={styles.scorecardDeleteText}>✕</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      );
                    })
                  }

                  {/* Create Scorecard Button: the main thing to do with a course */}
                  {tournament && !isCompleted && (
                    <TouchableOpacity
                      style={styles.createScorecardButton}
                      onPress={() => {
                        setScorecardModalCourse(course);
                        setScorecardSelectedPlayers(user?.id ? [user.id] : []);
                        setShowScorecardModal(true);
                      }}
                      activeOpacity={0.7}
                    >
                      <Text style={styles.createScorecardText}>Start a Scorecard</Text>
                    </TouchableOpacity>
                  )}

                </View>
              </View>
            );
          })
        ))}
      </View>

      <View style={styles.sectionDivider} />

      {/* Player Leaderboard Section */}
      {tournament && courses.length > 0 && (
        <View style={styles.section}>
          <TouchableOpacity
            style={styles.leaderboardBanner}
            onPress={() => navigation.navigate('FullLeaderboard', {
              tournament,
              courses,
              tournamentId: tournament?.id || tournamentId,
              tournamentName,
            })}
            activeOpacity={0.8}
          >
            <Text style={styles.sectionTitle}>LEADERBOARD</Text>
            <Text style={styles.leaderboardBannerLink}>Full Details →</Text>
          </TouchableOpacity>

          <View style={styles.leaderboardCard}>
            {/* Header Row */}
            <View style={[styles.simpleLeaderRow, styles.simpleLeaderHeaderRow]}>
              <Text style={[styles.simpleLeaderHeaderText, { flex: 1 }]}>#</Text>
              <Text style={[styles.simpleLeaderHeaderText, { flex: 3 }]}>Player</Text>
              <Text style={[styles.simpleLeaderHeaderText, { flex: 2, textAlign: 'center' }]}>Top {TOP_ROUNDS} Avg</Text>
              <Text style={[styles.simpleLeaderHeaderText, { flex: 1, textAlign: 'center' }]}>Birdies</Text>
            </View>

            {tournament?.players && tournament.players.length > 0 ? (
              playerStandings(tournament, courses).map(({ player, average, roundsCounted, birdies, eagles }, index) => (
                <View key={player.id} style={[styles.simpleLeaderRow, index % 2 === 1 && styles.simpleLeaderRowAlt]}>
                  <Text style={[styles.simpleLeaderRank, { flex: 1 }]}>{average !== null ? index + 1 : '—'}</Text>
                  <Text style={[styles.simpleLeaderPlayer, { flex: 3 }]} numberOfLines={1}>{player.username}</Text>
                  <Text style={[styles.simpleLeaderPoints, { flex: 2, textAlign: 'center' }]}>
                    {formatAverage(average)}
                    {average !== null && roundsCounted < TOP_ROUNDS && (
                      <Text style={styles.roundsCounted}>{`  ${roundsCounted}/${TOP_ROUNDS}`}</Text>
                    )}
                  </Text>
                  <Text style={[styles.simpleLeaderBirdie, { flex: 1, textAlign: 'center' }]}>
                    {birdies}{eagles > 0 ? '*' : ''}
                  </Text>
                </View>
              ))
            ) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyText}>No players have joined yet</Text>
              </View>
            )}
          </View>
          <Text style={styles.leaderboardNote}>
            Average Stableford points of each player's best {TOP_ROUNDS} finished rounds ("2/{TOP_ROUNDS}" = only 2 finished so far). * = an eagle or better.
          </Text>
        </View>
      )}

      {/* Action Buttons */}
      <View style={styles.actions}>
        {isCreator && isCompleted && isLatestSeason && (
          <TouchableOpacity style={styles.primaryButton} onPress={openRenewModal}>
            <Text style={styles.primaryButtonText}>↻  Renew for Next Season</Text>
          </TouchableOpacity>
        )}

        {isCreator && !isCompleted && (series?.pastPlayers.length || 0) > 0 && (
          <TouchableOpacity style={styles.shareButton} onPress={() => setShowPastPlayersModal(true)}>
            <Text style={styles.shareButtonText}>
              + Add Players From Previous Seasons ({series?.pastPlayers.length})
            </Text>
          </TouchableOpacity>
        )}

        {tournament && !justCreated && (
          <>
            <TouchableOpacity style={styles.shareButton} onPress={shareTournament}>
              <Text style={styles.shareButtonText}>
                Invite Players · Code {tournament.id}
              </Text>
            </TouchableOpacity>
            {!!shareMessage && <Text style={[styles.shareMessage, styles.shareMessageDark]}>{shareMessage}</Text>}
          </>
        )}

        {isCreator && (
          <TouchableOpacity
            style={isCompleted ? styles.shareButton : styles.endButton}
            onPress={() => setShowEndModal(true)}
          >
            <Text style={isCompleted ? styles.shareButtonText : styles.endButtonText}>
              {isCompleted ? 'Email Results' : '🏁  End Tournament'}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {/* End Tournament Modal */}
      <Modal
        visible={showEndModal}
        animationType="slide"
        transparent={true}
        onRequestClose={closeEndModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            {endResult?.ok ? (
              <>
                <Text style={styles.modalTitle}>Results Sent</Text>
                <Text style={styles.modalSubtitle}>{endResult.message}</Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={[styles.modalAddButton, { flex: 1 }]} onPress={closeEndModal}>
                    <Text style={styles.modalAddText}>Done</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.modalTitle}>{isCompleted ? 'Email Results' : 'End Tournament'}</Text>
                <Text style={styles.modalSubtitle}>
                  {isCompleted
                    ? 'Send the final standings, stats and a link to this tournament to:'
                    : 'This marks the tournament as completed. The final standings, stats and a link to this tournament will be emailed to:'}
                </Text>
                <TextInput
                  style={[styles.urlInput, { minHeight: 44, marginBottom: 12 }]}
                  placeholder="name@example.com"
                  value={endEmail}
                  onChangeText={setEndEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {endResult && !endResult.ok && (
                  <Text style={styles.endError}>{endResult.message}</Text>
                )}
                <View style={[styles.modalActions, { marginTop: 12 }]}>
                  <TouchableOpacity style={styles.modalCancelButton} onPress={closeEndModal}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalAddButton, (!endEmail.trim() || isEnding) && styles.disabledButton]}
                    onPress={endTournament}
                    disabled={!endEmail.trim() || isEnding}
                  >
                    <Text style={styles.modalAddText}>
                      {isEnding ? 'Sending...' : isCompleted ? 'Send' : 'End & Send'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Renew Tournament Modal */}
      <Modal
        visible={showRenewModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowRenewModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Renew for Next Season</Text>
            <Text style={styles.modalSubtitle}>
              Starts a new season linked to {tournamentName}. You can then re-add its players and courses.
            </Text>
            <TextInput
              style={[styles.urlInput, { minHeight: 44, marginBottom: 12 }]}
              placeholder="New season name, e.g. LIT 2027"
              value={renewName}
              onChangeText={setRenewName}
              autoFocus
            />
            {!!renewError && <Text style={styles.endError}>{renewError}</Text>}
            <View style={[styles.modalActions, { marginTop: 12 }]}>
              <TouchableOpacity style={styles.modalCancelButton} onPress={() => setShowRenewModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalAddButton, (!renewName.trim() || isRenewing) && styles.disabledButton]}
                onPress={renewTournament}
                disabled={!renewName.trim() || isRenewing}
              >
                <Text style={styles.modalAddText}>{isRenewing ? 'Creating...' : 'Create Season'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Players From Previous Seasons Modal */}
      <Modal
        visible={showPastPlayersModal}
        animationType="slide"
        transparent={true}
        onRequestClose={closePastPlayersModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Players</Text>
            <Text style={styles.modalSubtitle}>Players from previous seasons</Text>
            <TouchableOpacity
              style={styles.selectAllButton}
              onPress={() => setSelectedPastPlayers(
                selectedPastPlayers.length === series?.pastPlayers.length ? [] : (series?.pastPlayers || []).map((p: any) => p.id)
              )}
            >
              <Text style={styles.selectAllText}>
                {selectedPastPlayers.length === series?.pastPlayers.length ? 'Select none' : 'Select all'}
              </Text>
            </TouchableOpacity>
            <ScrollView style={{ maxHeight: 300, marginBottom: 16 }}>
              {(series?.pastPlayers || []).map((player: any) => {
                const isSelected = selectedPastPlayers.includes(player.id);
                return (
                  <TouchableOpacity
                    key={player.id}
                    style={[styles.playerSelectRow, isSelected && styles.playerSelectRowSelected]}
                    onPress={() => setSelectedPastPlayers(prev =>
                      prev.includes(player.id) ? prev.filter(id => id !== player.id) : [...prev, player.id]
                    )}
                    activeOpacity={0.7}
                  >
                    <View style={[styles.playerSelectCheck, isSelected && styles.playerSelectCheckSelected]}>
                      {isSelected && <Text style={styles.playerSelectCheckMark}>✓</Text>}
                    </View>
                    <Text style={[styles.playerSelectName, isSelected && styles.playerSelectNameSelected]}>
                      {player.username}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {!!pastPlayersError && <Text style={[styles.endError, { marginBottom: 12 }]}>{pastPlayersError}</Text>}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelButton} onPress={closePastPlayersModal}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalAddButton, (selectedPastPlayers.length === 0 || isAddingPlayers) && styles.disabledButton]}
                onPress={addPastPlayers}
                disabled={selectedPastPlayers.length === 0 || isAddingPlayers}
              >
                <Text style={styles.modalAddText}>
                  {isAddingPlayers ? 'Adding...' : `Add ${selectedPastPlayers.length || ''}`.trim()}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Course Modal */}
      <Modal
        visible={!!editingCourse}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setEditingCourse(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '85%' }]}>
            <Text style={styles.modalTitle}>Edit Course</Text>
            <Text style={styles.modalSubtitle}>{editingCourse?.name}</Text>

            <View style={styles.editHoleHeader}>
              <Text style={[styles.editHoleHeaderText, { width: 40 }]}>Hole</Text>
              <Text style={[styles.editHoleHeaderText, { width: 60 }]}>Par</Text>
              <Text style={[styles.editHoleHeaderText, { width: 60 }]}>SI</Text>
            </View>

            <ScrollView style={{ maxHeight: 400 }}>
              {editHoles.map((hole, idx) => (
                <View key={hole.number} style={styles.editHoleRow}>
                  <Text style={styles.editHoleNumber}>{hole.number}</Text>
                  <TextInput
                    style={styles.editHoleInput}
                    value={hole.par !== null && hole.par !== undefined ? String(hole.par) : ''}
                    onChangeText={val => {
                      const updated = [...editHoles];
                      updated[idx] = { ...updated[idx], par: val === '' ? null : parseInt(val) || null };
                      setEditHoles(updated);
                    }}
                    keyboardType="numeric"
                    maxLength={1}
                    placeholder="-"
                  />
                  <TextInput
                    style={styles.editHoleInput}
                    value={hole.handicap !== null && hole.handicap !== undefined ? String(hole.handicap) : ''}
                    onChangeText={val => {
                      const updated = [...editHoles];
                      updated[idx] = { ...updated[idx], handicap: val === '' ? null : parseInt(val) || null };
                      setEditHoles(updated);
                    }}
                    keyboardType="numeric"
                    maxLength={2}
                    placeholder="-"
                  />
                </View>
              ))}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={() => setEditingCourse(null)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalAddButton}
                onPress={saveEditedCourse}
              >
                <Text style={styles.modalAddText}>Save Changes</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Create Scorecard Modal — multi-step */}
      <Modal
        visible={showScorecardModal}
        animationType="slide"
        transparent={true}
        onRequestClose={resetScorecardModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>

            {/* Step 1 — Players */}
            {scorecardModalStep === 'players' && (
              <>
                <Text style={styles.modalTitle}>Create Scorecard</Text>
                <Text style={styles.modalSubtitle}>{scorecardModalCourse?.name}{'\n'}Select players in your group</Text>
                <ScrollView style={{ maxHeight: 260, marginBottom: 16 }}>
                  {(tournament?.players || []).map((player: any) => {
                    const isSelected = scorecardSelectedPlayers.includes(player.id);
                    const isCurrentUser = player.id === user?.id;
                    return (
                      <TouchableOpacity
                        key={player.id}
                        style={[styles.playerSelectRow, isSelected && styles.playerSelectRowSelected]}
                        onPress={() => !isCurrentUser && toggleScorecardPlayer(player.id)}
                        activeOpacity={isCurrentUser ? 1 : 0.7}
                      >
                        <View style={[styles.playerSelectCheck, isSelected && styles.playerSelectCheckSelected]}>
                          {isSelected && <Text style={styles.playerSelectCheckMark}>✓</Text>}
                        </View>
                        <Text style={[styles.playerSelectName, isSelected && styles.playerSelectNameSelected]}>
                          {player.username}{isCurrentUser ? ' (you)' : ''}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelButton} onPress={resetScorecardModal}>
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalAddButton, scorecardSelectedPlayers.length === 0 && styles.disabledButton]}
                    onPress={() => setScorecardModalStep('guests')}
                    disabled={scorecardSelectedPlayers.length === 0}
                  >
                    <Text style={styles.modalAddText}>Next →</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {/* Step 2 — Guests */}
            {scorecardModalStep === 'guests' && (
              <>
                <Text style={styles.modalTitle}>Add Guests</Text>
                <Text style={styles.modalSubtitle}>Optional — players without accounts</Text>
                <ScrollView style={{ maxHeight: 160, marginBottom: 12 }}>
                  {guestPlayers.map(g => (
                    <View key={g.id} style={styles.playerSelectRow}>
                      <Text style={[styles.playerSelectName, { flex: 1 }]}>{g.name}</Text>
                      <TouchableOpacity onPress={() => setGuestPlayers(prev => prev.filter(x => x.id !== g.id))}>
                        <Text style={{ color: '#c62828', fontSize: 16, paddingHorizontal: 8 }}>✕</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 16 }}>
                  <TextInput
                    style={[styles.urlInput, { flex: 1, minHeight: 44, marginBottom: 0, fontSize: 14 }]}
                    placeholder="Guest name"
                    value={guestNameInput}
                    onChangeText={setGuestNameInput}
                    onSubmitEditing={() => {
                      if (guestNameInput.trim()) {
                        setGuestPlayers(prev => [...prev, { id: 'guest_' + Math.random().toString(36).substr(2, 6), name: guestNameInput.trim() }]);
                        setGuestNameInput('');
                      }
                    }}
                  />
                  <TouchableOpacity
                    style={[styles.modalAddButton, { flex: 0, paddingHorizontal: 16 }]}
                    onPress={() => {
                      if (guestNameInput.trim()) {
                        setGuestPlayers(prev => [...prev, { id: 'guest_' + Math.random().toString(36).substr(2, 6), name: guestNameInput.trim() }]);
                        setGuestNameInput('');
                      }
                    }}
                  >
                    <Text style={styles.modalAddText}>+ Add</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.modalActions}>
                  <TouchableOpacity style={styles.modalCancelButton} onPress={() => setScorecardModalStep('players')}>
                    <Text style={styles.modalCancelText}>← Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalAddButton} onPress={() => setScorecardModalStep('sideGame')}>
                    <Text style={styles.modalAddText}>Next →</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {/* Step 3 — Side Game */}
            {scorecardModalStep === 'sideGame' && (
              <>
                <Text style={styles.modalTitle}>Side Game</Text>
                <Text style={styles.modalSubtitle}>Optional — track a game within your group</Text>

                {/* Type selection */}
                {(['none', 'topX', 'team'] as const).map(type => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.sideGameOption, sideGameType === type && styles.sideGameOptionSelected]}
                    onPress={() => setSideGameType(type)}
                  >
                    <View style={[styles.sideGameRadio, sideGameType === type && styles.sideGameRadioSelected]} />
                    <Text style={[styles.sideGameOptionText, sideGameType === type && styles.sideGameOptionTextSelected]}>
                      {type === 'none' ? 'None' : type === 'topX' ? 'Top X' : 'Team Game'}
                    </Text>
                  </TouchableOpacity>
                ))}

                {/* Top X config */}
                {sideGameType === 'topX' && (
                  <View style={styles.sideGameConfig}>
                    <Text style={styles.sideGameConfigLabel}>COUNT TOP HOW MANY SCORES?</Text>
                    <View style={styles.sideGameXRow}>
                      {([1, 2, 3] as const).map(n => (
                        <TouchableOpacity
                          key={n}
                          style={[styles.sideGameXBtn, topXValue === n && styles.sideGameXBtnSelected]}
                          onPress={() => setTopXValue(n)}
                        >
                          <Text style={[styles.sideGameXBtnText, topXValue === n && styles.sideGameXBtnTextSelected]}>{n}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

                {/* Team config */}
                {sideGameType === 'team' && (
                  <View style={styles.sideGameConfig}>
                    <Text style={styles.sideGameConfigLabel}>ASSIGN TEAMS</Text>
                    {[...scorecardSelectedPlayers.map((id: string) => ({
                      id,
                      name: tournament?.players?.find((p: any) => p.id === id)?.username || id
                    })), ...guestPlayers].map(player => (
                      <View key={player.id} style={styles.teamAssignRow}>
                        <Text style={styles.teamAssignName}>{player.name}</Text>
                        <View style={styles.teamBtnRow}>
                          {([0, 1] as const).map(team => (
                            <TouchableOpacity
                              key={team}
                              style={[styles.teamBtn, teamAssignments[player.id] === team && styles.teamBtnSelected]}
                              onPress={() => setTeamAssignments(prev => ({ ...prev, [player.id]: team }))}
                            >
                              <Text style={[styles.teamBtnText, teamAssignments[player.id] === team && styles.teamBtnTextSelected]}>
                                {team === 0 ? 'A' : 'B'}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                <View style={[styles.modalActions, { marginTop: 16 }]}>
                  <TouchableOpacity style={styles.modalCancelButton} onPress={() => setScorecardModalStep('guests')}>
                    <Text style={styles.modalCancelText}>← Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.modalAddButton} onPress={createScorecard}>
                    <Text style={styles.modalAddText}>Start</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

          </View>
        </View>
      </Modal>

      {/* Add Course Modal */}
      <Modal
        visible={showAddCourseModal}
        animationType="slide"
        transparent={true}
        onRequestClose={closeAddCourseModal}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Add Course</Text>

            {tournament && (series?.pastCourses.length || 0) > 0 && (
              <>
                <Text style={styles.pastCoursesLabel}>FROM PREVIOUS SEASONS</Text>
                <ScrollView style={{ maxHeight: 220, marginBottom: 8 }}>
                  {(series?.pastCourses || []).map((pastCourse: any) => (
                    <TouchableOpacity
                      key={`${pastCourse.tournamentId}-${pastCourse.courseId}`}
                      style={styles.pastCourseRow}
                      onPress={() => copyPastCourse(pastCourse)}
                      disabled={!!copyingCourseId}
                      activeOpacity={0.7}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.pastCourseName}>{pastCourse.name}</Text>
                        <Text style={styles.pastCourseMeta}>
                          {pastCourse.tournamentName} · Par {pastCourse.totalPar ?? '-'}
                        </Text>
                      </View>
                      <Text style={styles.pastCourseAction}>
                        {copyingCourseId === pastCourse.courseId ? 'Adding...' : '+ Add'}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                {!!copyCourseError && <Text style={[styles.endError, { marginBottom: 8 }]}>{copyCourseError}</Text>}
                <Text style={styles.pastCoursesLabel}>OR A NEW COURSE</Text>
              </>
            )}
            {addCourseMode === 'url' ? (
              <>
                <Text style={styles.modalSubtitle}>
                  Paste the link to the course's scorecard page (e.g. on BlueGolf, 18Birdies or the club's own site)
                </Text>
                <TextInput
                  style={styles.urlInput}
                  placeholder="https://..."
                  placeholderTextColor="#888"
                  value={courseUrl}
                  onChangeText={setCourseUrl}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  onSubmitEditing={addCourse}
                />
                <TouchableOpacity onPress={() => { setAddCourseMode('manual'); setAddCourseError(''); }} style={styles.modeSwitch}>
                  <Text style={styles.modeSwitchText}>No scorecard online? Enter it yourself →</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.modalSubtitle}>
                  Name the course. You'll then enter the par and stroke index (SI) for each hole.
                </Text>
                <TextInput
                  style={[styles.urlInput, { minHeight: 44 }]}
                  placeholder="Course name"
                  placeholderTextColor="#888"
                  value={manualCourseName}
                  onChangeText={setManualCourseName}
                  onSubmitEditing={addManualCourse}
                  maxLength={120}
                />
                <View style={styles.holeCountRow}>
                  {([18, 9] as const).map(count => (
                    <TouchableOpacity
                      key={count}
                      style={[styles.teeSelectionButton, manualHoleCount === count && styles.teeSelectionButtonSelected]}
                      onPress={() => setManualHoleCount(count)}
                    >
                      <Text style={[styles.teeSelectionButtonText, manualHoleCount === count && styles.teeSelectionButtonTextSelected]}>
                        {count} holes
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity onPress={() => { setAddCourseMode('url'); setAddCourseError(''); }} style={styles.modeSwitch}>
                  <Text style={styles.modeSwitchText}>← Use a scorecard link instead</Text>
                </TouchableOpacity>
              </>
            )}

            {!!addCourseError && <Text style={[styles.endError, { marginBottom: 12 }]}>{addCourseError}</Text>}

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelButton}
                onPress={closeAddCourseModal}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>

              {addCourseMode === 'url' ? (
                <TouchableOpacity
                  style={[styles.modalAddButton, (!courseUrl.trim() || isLoading) && styles.disabledButton]}
                  onPress={addCourse}
                  disabled={!courseUrl.trim() || isLoading}
                >
                  <Text style={styles.modalAddText}>
                    {isLoading ? 'Reading scorecard...' : 'Add Course'}
                  </Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={[styles.modalAddButton, (!manualCourseName.trim() || isLoading) && styles.disabledButton]}
                  onPress={addManualCourse}
                  disabled={!manualCourseName.trim() || isLoading}
                >
                  <Text style={styles.modalAddText}>
                    {isLoading ? 'Adding...' : 'Next: Enter Holes'}
                  </Text>
                </TouchableOpacity>
              )}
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
    backgroundColor: '#f0f3f0',
  },
  scrollContent: {
    paddingBottom: 60,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: 'rgba(0,0,0,0.06)',
    marginHorizontal: 20,
  },

  // Header
  header: {
    backgroundColor: '#062612',
    padding: 20,
    paddingTop: 60,
    paddingBottom: 28,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: -12,
    marginBottom: 4,
  },
  backButtonText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    fontWeight: '500',
  },
  title: {
    fontSize: 28,
    fontWeight: '300',
    color: '#ffffff',
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.4)',
  },
  idBadge: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 3,
    paddingHorizontal: 12,
    paddingVertical: 5,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  idBadgeText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 1,
  },
  headerBadges: {
    flexDirection: 'row',
    gap: 8,
  },
  completedBadge: {
    backgroundColor: 'rgba(45,158,95,0.3)',
    borderColor: 'rgba(45,158,95,0.6)',
  },
  completedBadgeText: {
    color: '#ffffff',
  },
  seasonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  seasonChip: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  seasonChipCurrent: {
    backgroundColor: '#ffffff',
    borderColor: '#ffffff',
  },
  seasonChipText: {
    color: 'rgba(255,255,255,0.7)',
    fontSize: 12,
  },
  seasonChipTextCurrent: {
    color: '#062612',
    fontWeight: '600',
  },

  // Sections
  section: {
    paddingHorizontal: 20,
    paddingTop: 24,
    paddingBottom: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1f7a47',
    letterSpacing: 2,
    marginBottom: 0,
  },
  sectionToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  toggleArrow: {
    fontSize: 11,
    color: '#2d9e5f',
  },
  leaderboardBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  leaderboardBannerLink: {
    fontSize: 12,
    color: '#2d9e5f',
    fontWeight: '500',
  },
  simpleLeaderHeaderRow: {
    backgroundColor: '#062612',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  simpleLeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  simpleLeaderRowAlt: {
    backgroundColor: '#f7f9f7',
  },
  simpleLeaderHeaderText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.7)',
    letterSpacing: 0.5,
  },
  simpleLeaderRank: {
    fontSize: 13,
    color: '#666',
    fontWeight: '500',
  },
  simpleLeaderPlayer: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1a2e1b',
  },
  simpleLeaderPoints: {
    fontSize: 15,
    fontWeight: '600',
    color: '#064E3B',
  },
  simpleLeaderBirdie: {
    fontSize: 15,
    fontWeight: '600',
    color: '#e64a19',
  },
  addButton: {
    backgroundColor: '#2d9e5f',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 4,
  },
  addButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },

  // Empty / loading states
  emptyState: {
    alignItems: 'center',
    padding: 36,
    backgroundColor: 'white',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 15,
    color: '#888',
    fontWeight: '400',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtext: {
    fontSize: 13,
    color: '#666',
    textAlign: 'center',
  },
  emptyAddButton: {
    marginTop: 18,
    marginBottom: 0,
    alignSelf: 'stretch',
  },
  loadErrorBox: {
    margin: 20,
    marginBottom: 0,
    padding: 16,
    borderRadius: 6,
    backgroundColor: '#fdecea',
    borderWidth: 1,
    borderColor: '#f5c2bd',
  },
  loadErrorText: {
    color: '#8a1c12',
    fontSize: 14,
    marginBottom: 10,
  },
  loadErrorButton: {
    alignSelf: 'flex-start',
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 4,
    backgroundColor: '#c62828',
  },
  loadErrorButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  welcomeBox: {
    margin: 20,
    marginBottom: 0,
    padding: 18,
    borderRadius: 6,
    backgroundColor: '#e8f5ec',
    borderWidth: 1,
    borderColor: '#b9dfc6',
  },
  welcomeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#064E3B',
    marginBottom: 6,
  },
  welcomeText: {
    fontSize: 14,
    color: '#2f4f3a',
    lineHeight: 20,
    marginBottom: 14,
  },
  welcomeButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 4,
    backgroundColor: '#2d9e5f',
  },
  welcomeButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  shareMessage: {
    marginTop: 10,
    fontSize: 13,
    color: '#2f4f3a',
    textAlign: 'center',
  },
  shareMessageDark: {
    marginTop: -4,
    marginBottom: 12,
  },
  roundsCounted: {
    fontSize: 11,
    fontWeight: '400',
    color: '#666',
  },
  leaderboardNote: {
    fontSize: 12,
    color: '#666',
    marginTop: 8,
    lineHeight: 17,
  },
  modeSwitch: {
    minHeight: 40,
    justifyContent: 'center',
    marginBottom: 8,
  },
  modeSwitchText: {
    color: '#1f7a47',
    fontSize: 14,
    fontWeight: '500',
  },
  holeCountRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  loadingText: {
    fontSize: 14,
    color: '#aaa',
    textAlign: 'center',
    padding: 30,
  },

  // Course cards
  courseCard: {
    backgroundColor: 'white',
    borderRadius: 6,
    marginBottom: 10,
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    overflow: 'hidden',
  },
  courseAccent: {
    width: 3,
    backgroundColor: '#2d9e5f',
  },
  courseCardContent: {
    flex: 1,
    padding: 14,
  },
  courseInfo: {
    paddingLeft: 46,
    minHeight: 68,
    paddingRight: 8,
    marginBottom: 4,
  },
  courseName: {
    fontSize: 16,
    fontWeight: '500',
    color: '#1a2e1b',
    marginBottom: 8,
  },
  courseChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chip: {
    backgroundColor: '#f0f4f0',
    borderRadius: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipText: {
    fontSize: 11,
    color: '#666',
    fontWeight: '500',
  },
  teeChip: {
    backgroundColor: 'rgba(45,158,95,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(45,158,95,0.3)',
  },
  teeChipText: {
    color: '#2d9e5f',
    fontWeight: '600',
  },
  courseLocation: {
    fontSize: 12,
    color: '#aaa',
    marginBottom: 4,
  },
  courseDetails: {
    fontSize: 11,
    color: '#bbb',
    marginBottom: 2,
  },
  selectedTeeText: {
    fontSize: 12,
    color: '#2d9e5f',
    fontWeight: '500',
    marginTop: 4,
  },

  // Tee selection
  teeSelectionContainer: {
    marginTop: 14,
    paddingLeft: 38,
  },
  teeSelectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2d9e5f',
    letterSpacing: 1.5,
    marginBottom: 8,
  },
  teeButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  teeSelectionButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#fafafa',
    marginRight: 8,
    marginBottom: 8,
  },
  teeSelectionButtonSelected: {
    borderColor: '#2d9e5f',
    backgroundColor: '#2d9e5f',
  },
  teeSelectionButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#777',
  },
  teeSelectionButtonTextSelected: {
    color: 'white',
    fontWeight: '600',
  },

  // Course action buttons
  courseButtonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 12,
    gap: 8,
  },
  editCourseButton: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#1565c0',
  },
  editCourseButtonText: {
    color: '#1565c0',
    fontSize: 12,
    fontWeight: '500',
  },
  deleteCourseButton: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#c62828',
  },
  deleteCourseButtonText: {
    color: '#c62828',
    fontSize: 12,
    fontWeight: '500',
  },

  // Order controls
  orderControls: {
    position: 'absolute',
    left: 8,
    top: 14,
    flexDirection: 'column',
    zIndex: 10,
  },
  orderButton: {
    backgroundColor: 'rgba(45,158,95,0.08)',
    borderRadius: 3,
    width: 34,
    height: 32,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 3,
  },
  disabledOrderButton: {
    backgroundColor: 'rgba(200,200,200,0.1)',
  },
  orderButtonText: {
    color: '#1f7a47',
    fontSize: 15,
    fontWeight: '600',
  },
  disabledOrderButtonText: {
    color: '#ddd',
  },

  // Leaderboard
  leaderboardCard: {
    backgroundColor: 'white',
    borderRadius: 6,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
    marginBottom: 12,
    width: '100%',
  },
  leaderboardScrollContent: {
    flexGrow: 1,
  },
  leaderboard: {
    padding: 0,
  },
  leaderboardHeaderRow: {
    backgroundColor: '#062612',
    paddingVertical: 10,
  },
  leaderboardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    paddingVertical: 10,
  },
  playerNameHeader: {
    width: 120,
    paddingHorizontal: 14,
  },
  courseHeader: {
    width: 95,
    paddingHorizontal: 6,
    alignItems: 'center',
    marginHorizontal: 1,
  },
  scoreHeader: {
    width: 72,
    paddingHorizontal: 4,
    alignItems: 'center',
  },
  playerNameCell: {
    width: 120,
    paddingHorizontal: 14,
  },
  scoreCell: {
    width: 95,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 1,
  },
  leaderboardHeaderText: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  playerNameText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#1a2e1b',
  },
  scoreText: {
    fontSize: 14,
    color: '#555',
    textAlign: 'center',
  },
  birdieText: {
    fontSize: 14,
    color: '#e64a19',
    fontWeight: '600',
    textAlign: 'center',
  },
  pointsText: {
    fontSize: 14,
    color: '#7b1fa2',
    fontWeight: '600',
    textAlign: 'center',
  },
  toParText: {
    fontSize: 14,
    color: '#2d9e5f',
    fontWeight: '600',
    textAlign: 'center',
  },
  clickableScoreText: {
    color: '#1565c0',
    textDecorationLine: 'underline',
  },

  // Action buttons
  actions: {
    padding: 20,
    paddingTop: 8,
  },
  primaryButton: {
    backgroundColor: '#2d9e5f',
    padding: 15,
    borderRadius: 4,
    alignItems: 'center',
    marginBottom: 12,
  },
  disabledButton: {
    backgroundColor: 'rgba(45,158,95,0.25)',
  },
  primaryButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  shareButton: {
    backgroundColor: 'transparent',
    padding: 15,
    borderRadius: 4,
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2d9e5f',
  },
  shareButtonText: {
    color: '#2d9e5f',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  endButton: {
    backgroundColor: 'transparent',
    padding: 15,
    borderRadius: 4,
    alignItems: 'center',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#c62828',
  },
  endButtonText: {
    color: '#c62828',
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.5,
  },
  endError: {
    color: '#c62828',
    fontSize: 13,
    textAlign: 'center',
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: 'white',
    margin: 20,
    padding: 24,
    borderRadius: 6,
    width: '90%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '400',
    color: '#062612',
    marginBottom: 8,
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#aaa',
    marginBottom: 20,
    textAlign: 'center',
  },
  urlInput: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 6,
    padding: 14,
    fontSize: 14,
    marginBottom: 24,
    backgroundColor: '#fafafa',
    minHeight: 60,
    textAlignVertical: 'top',
    color: '#1a1a1a',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalCancelButton: {
    flex: 0.45,
    padding: 13,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 4,
  },
  modalCancelText: {
    color: '#aaa',
    fontSize: 14,
    fontWeight: '500',
  },
  modalAddButton: {
    flex: 0.45,
    backgroundColor: '#2d9e5f',
    padding: 13,
    borderRadius: 4,
    alignItems: 'center',
  },
  modalAddText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },

  // Previous seasons (add course + add players modals)
  pastCoursesLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#2d9e5f',
    letterSpacing: 2,
    marginBottom: 8,
    marginTop: 8,
  },
  pastCourseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  pastCourseName: {
    fontSize: 14,
    color: '#1a2e1b',
    fontWeight: '500',
  },
  pastCourseMeta: {
    fontSize: 11,
    color: '#aaa',
    marginTop: 2,
  },
  pastCourseAction: {
    fontSize: 13,
    color: '#2d9e5f',
    fontWeight: '500',
    paddingLeft: 12,
  },
  selectAllButton: {
    alignSelf: 'flex-end',
    marginBottom: 4,
  },
  selectAllText: {
    fontSize: 12,
    color: '#2d9e5f',
    fontWeight: '500',
  },

  // Edit course modal table
  editHoleHeader: {
    flexDirection: 'row',
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: '#f5f5f5',
    borderRadius: 4,
    marginBottom: 4,
  },
  editHoleHeaderText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#888',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  editHoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  editHoleNumber: {
    width: 40,
    fontSize: 13,
    fontWeight: '500',
    color: '#555',
    textAlign: 'center',
  },
  editHoleInput: {
    width: 60,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 4,
    paddingVertical: 4,
    paddingHorizontal: 8,
    fontSize: 14,
    textAlign: 'center',
    marginHorizontal: 2,
    backgroundColor: '#fafafa',
    color: '#1a1a1a',
  },

  // Group Scorecards
  createScorecardButton: {
    marginTop: 12,
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 4,
    backgroundColor: '#2d9e5f',
    alignItems: 'center',
  },
  createScorecardText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
  },
  scorecardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    backgroundColor: '#f5f8f5',
    borderRadius: 6,
    overflow: 'hidden',
  },
  scorecardItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  scorecardIcon: {
    fontSize: 14,
  },
  scorecardInfo: {
    flex: 1,
  },
  scorecardPlayers: {
    fontSize: 13,
    fontWeight: '500',
    color: '#1a2e1b',
  },
  scorecardMeta: {
    fontSize: 11,
    color: '#aaa',
    marginTop: 1,
  },
  scorecardItemSubmitted: {
    backgroundColor: '#f5f8f5',
  },
  scorecardSubmittedBadge: {
    backgroundColor: '#2d9e5f',
    borderRadius: 3,
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  scorecardSubmittedBadgeText: {
    color: 'white',
    fontSize: 11,
    fontWeight: 'bold',
  },
  scorecardDeleteBtn: {
    minWidth: 44,
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'transparent',
  },
  scorecardDeleteText: {
    fontSize: 12,
    color: '#ccc',
    fontWeight: 'bold',
  },

  // Player selection in scorecard modal
  playerSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    gap: 12,
  },
  playerSelectRowSelected: {
    backgroundColor: '#f5f8f5',
  },
  playerSelectCheck: {
    width: 22,
    height: 22,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: '#ddd',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerSelectCheckSelected: {
    backgroundColor: '#2d9e5f',
    borderColor: '#2d9e5f',
  },
  playerSelectCheckMark: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  playerSelectName: {
    fontSize: 15,
    color: '#555',
    fontWeight: '400',
  },
  playerSelectNameSelected: {
    color: '#062612',
    fontWeight: '500',
  },

  // Side game option rows
  sideGameOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
    gap: 10,
  },
  sideGameOptionSelected: {
    backgroundColor: '#f5f8f5',
  },
  sideGameRadio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#aaa',
  },
  sideGameRadioSelected: {
    borderColor: '#2d9e5f',
    backgroundColor: '#2d9e5f',
  },
  sideGameOptionText: {
    fontSize: 15,
    color: '#555',
  },
  sideGameOptionTextSelected: {
    color: '#062612',
    fontWeight: '500',
  },

  // Side game config block
  sideGameConfig: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e8e8e8',
  },
  sideGameConfigLabel: {
    fontSize: 11,
    color: '#888',
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  sideGameXRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sideGameXBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#ddd',
    alignItems: 'center',
  },
  sideGameXBtnSelected: {
    borderColor: '#2d9e5f',
    backgroundColor: '#2d9e5f',
  },
  sideGameXBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#555',
  },
  sideGameXBtnTextSelected: {
    color: 'white',
  },

  // Team assignment
  teamAssignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  teamAssignName: {
    flex: 1,
    fontSize: 14,
    color: '#333',
  },
  teamBtnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  teamBtn: {
    width: 36,
    height: 32,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#ddd',
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamBtnSelected: {
    borderColor: '#2d9e5f',
    backgroundColor: '#2d9e5f',
  },
  teamBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#666',
  },
  teamBtnTextSelected: {
    color: 'white',
  },
});
