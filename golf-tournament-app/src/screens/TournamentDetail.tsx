import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, TextInput, Modal } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, HeaderButton, SectionHeader, Button, Icon } from '../components/ui';
import { colors, fonts, radius, shadow } from '../theme';
import { AppNavigation, AppRoute } from '../navigation/types';
import { API_ENDPOINTS } from '../config/api';
import { showAlert, confirmAction } from '../utils/notify';
import { playerStandings, formatOf, formatValue, describeFormat, countedText, TournamentFormat, MATCH_ALLOWANCES } from '../utils/scoring';
import FormatPicker from '../components/FormatPicker';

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
  const [sideGameType, setSideGameType] = useState<'none' | 'topX' | 'team' | 'match'>('none');
  const [topXValue, setTopXValue] = useState<1 | 2 | 3>(1);
  const [matchAllowance, setMatchAllowance] = useState(100);
  const [teamAssignments, setTeamAssignments] = useState<{[playerId: string]: 0 | 1}>({});
  // The course whose scorecards and actions are showing, and whether the creator's course controls are showing
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  // Changing how the tournament is ranked (creator)
  const [formatDraft, setFormatDraft] = useState<TournamentFormat | null>(null);
  const [isSavingFormat, setIsSavingFormat] = useState(false);
  const [formatError, setFormatError] = useState('');
  const [showEndModal, setShowEndModal] = useState(false);
  const [endEmail, setEndEmail] = useState('');
  const [isEnding, setIsEnding] = useState(false);
  const [endResult, setEndResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [series, setSeries] = useState<{ seriesName: string; seasons: any[]; pastPlayers: any[]; pastCourses: any[] } | null>(null);
  // Renaming the competition the seasons belong to (hold its button in the header)
  const [seriesNameDraft, setSeriesNameDraft] = useState<string | null>(null);
  const [isRenamingSeries, setIsRenamingSeries] = useState(false);
  const [renameSeriesError, setRenameSeriesError] = useState('');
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
    const added = data.tournament.courses[data.tournament.courses.length - 1];
    setExpandedCourseId(added?.id || null);
    return added;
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
    setMatchAllowance(100);
    setTeamAssignments({});
  };

  const createScorecard = async () => {
    if (!scorecardModalCourse) return;
    const tid = tournament?.id || tournamentId;
    if (sideGameType === 'match') {
      const sides = Object.values(teamAssignments);
      if (!sides.includes(0) || !sides.includes(1)) {
        showAlert('Match play', 'Put at least one player on each side.');
        return;
      }
    }
    const sideGame = sideGameType === 'topX'
      ? { type: 'topX', x: topXValue }
      : sideGameType === 'match'
      ? { type: 'match', teamAssignments, allowance: matchAllowance }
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

  const format = formatOf(tournament);
  const standings = tournament ? playerStandings(tournament, courses) : [];
  const leader = standings.length > 0 && standings[0].value !== null ? standings[0] : null;

  const renameSeries = async () => {
    if (seriesNameDraft === null || !tournament) return;
    setIsRenamingSeries(true);
    setRenameSeriesError('');
    try {
      const response = await fetch(API_ENDPOINTS.seriesName(tournament.id), {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: seriesNameDraft }),
      });
      const data = await response.json();
      if (data.success) {
        setSeries(prev => (prev ? { ...prev, seriesName: data.seriesName } : prev));
        setSeriesNameDraft(null);
      } else {
        setRenameSeriesError(data.error || 'Could not rename the competition.');
      }
    } catch (error) {
      setRenameSeriesError('No connection. Please try again.');
    } finally {
      setIsRenamingSeries(false);
    }
  };

  const saveFormat = async () => {
    if (!formatDraft || !tournament) return;
    setIsSavingFormat(true);
    setFormatError('');
    try {
      const response = await fetch(API_ENDPOINTS.tournamentFormat(tournament.id), {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: formatDraft }),
      });
      const data = await response.json();
      if (data.success) {
        setTournament(data.tournament);
        setFormatDraft(null);
      } else {
        setFormatError(data.error || 'Could not change the scoring. Please try again.');
      }
    } catch (error) {
      setFormatError('No connection. Please try again.');
    } finally {
      setIsSavingFormat(false);
    }
  };
  const chasers = leader ? standings.slice(1) : standings;
  const activeScorecards = (tournament?.scorecards || []).filter((sc: any) => !sc.submitted);
  const playerCount = tournament?.players?.length || 0;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const headerMeta = tournament
    ? `${plural(courses.length, 'course')} · ${plural(playerCount, 'player')} · Code ${tournament.id}`
    : `Code ${tournamentId}`;

  const openGroupScorecard = (sc: any) => {
    const course = courses.find(c => c.id === sc.courseId);
    navigation.navigate('GroupScorecard', {
      scorecard: sc,
      course: course || { id: sc.courseId, name: sc.courseName, holes: [], tees: [] },
      tournamentId: tournament?.id || tournamentId,
      tournamentName,
      selectedTeeIndex: tournament?.courseSettings?.[sc.courseId]?.selectedTeeIndex || 0,
    });
  };

  const startScorecardFor = (course: Course) => {
    setScorecardModalCourse(course);
    setScorecardSelectedPlayers(user?.id ? [user.id] : []);
    setShowScorecardModal(true);
  };

  const renderCourse = (course: Course, courseIndex: number) => {
    const expanded = expandedCourseId === course.id;
    const selectedTeeIndex = tournament?.courseSettings?.[course.id]?.selectedTeeIndex || 0;
    const selectedTee = course.tees?.[selectedTeeIndex] || course.tees?.[0];
    const courseScorecards = (tournament?.scorecards || []).filter((sc: any) => sc.courseId === course.id);
    const status = courseScorecards.some((sc: any) => !sc.submitted)
      ? 'In play'
      : standings.some(st => st.rounds[courseIndex]?.complete) ? 'Played' : '';

    return (
      <View key={course.id} style={[styles.courseRow, courseIndex < courses.length - 1 && styles.rowDivider]}>
        <TouchableOpacity
          style={styles.courseHead}
          onPress={() => setExpandedCourseId(expanded ? null : course.id)}
          activeOpacity={0.7}
          accessibilityLabel={`${course.name}, ${expanded ? 'hide' : 'show'} scorecards`}
        >
          <Text style={styles.courseIndex}>{courseIndex + 1}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.courseName}>{course.name}</Text>
            <Text style={styles.courseMeta}>
              Par {course.totalPar}{selectedTee ? ` · ${selectedTee.name} tees` : ''}{status ? ` · ${status}` : ''}
            </Text>
          </View>
          <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={colors.muted} />
        </TouchableOpacity>

        {managing && isCreator && (
          <View style={styles.manageArea}>
            {course.tees && course.tees.length > 1 && (
              <View style={styles.teeRow}>
                {course.tees.map((tee, index) => {
                  const isSelected = selectedTeeIndex === index;
                  return (
                    <TouchableOpacity
                      key={index}
                      style={[styles.chip, isSelected && styles.chipSelected]}
                      onPress={() => setTeeSelection(course.id, index)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.chipText, isSelected && styles.chipTextSelected]}>{tee.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
            <View style={styles.manageButtons}>
              <TouchableOpacity
                style={[styles.iconButton, courseIndex === 0 && styles.disabledButton]}
                onPress={() => moveCourse(course.id, 'up')}
                disabled={courseIndex === 0}
                accessibilityLabel="Move course up"
              >
                <Icon name="arrow-up" size={18} color={colors.green} />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.iconButton, courseIndex === courses.length - 1 && styles.disabledButton]}
                onPress={() => moveCourse(course.id, 'down')}
                disabled={courseIndex === courses.length - 1}
                accessibilityLabel="Move course down"
              >
                <Icon name="arrow-down" size={18} color={colors.green} />
              </TouchableOpacity>
              <View style={{ flex: 1 }} />
              <TouchableOpacity style={styles.textButton} onPress={() => openEditModal(course)}>
                <Text style={styles.textButtonText}>Edit holes</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.textButton} onPress={() => removeCourse(course.id)}>
                <Text style={[styles.textButtonText, { color: colors.danger }]}>Remove</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {expanded && (
          <View style={styles.courseBody}>
            {courseScorecards.map((sc: any) => (
              <View key={sc.id} style={styles.scorecardRow}>
                <TouchableOpacity style={styles.scorecardMain} onPress={() => openGroupScorecard(sc)} activeOpacity={0.7}>
                  <Icon name={sc.submitted ? 'check-circle' : 'edit-3'} size={16} color={sc.submitted ? colors.green : colors.brass} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.scorecardPlayers} numberOfLines={1}>{Object.values(sc.playerNames).join(', ')}</Text>
                    <Text style={styles.scorecardMeta}>{sc.submitted ? 'Submitted' : 'In progress'} · by {sc.createdByName}</Text>
                  </View>
                </TouchableOpacity>
                {canDeleteScorecard(sc) && (
                  <TouchableOpacity style={styles.iconButtonPlain} onPress={() => deleteScorecardGroup(sc.id)} accessibilityLabel="Delete scorecard">
                    <Icon name="trash-2" size={17} color={colors.muted} />
                  </TouchableOpacity>
                )}
              </View>
            ))}
            <View style={styles.courseActions}>
              {!isCompleted && (
                <Button label="New scorecard" onPress={() => startScorecardFor(course)} style={styles.courseActionButton} />
              )}
              <Button
                variant="secondary"
                label="My card"
                onPress={() => navigation.navigate('CourseScorecard', {
                  course,
                  tournamentId: tournament?.id || tournamentId,
                  tournamentName,
                  selectedTeeIndex,
                })}
                style={styles.courseActionButton}
              />
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scrollContent}>
      <ClubHeader
        onBack={() => navigation.goBack()}
        eyebrow={isCompleted ? 'FINAL RESULTS' : 'TOURNAMENT'}
        title={tournamentName}
        meta={headerMeta}
        right={tournament ? <HeaderButton icon="share" label="Invite" onPress={shareTournament} /> : undefined}
        overlap={leader ? 56 : 0}
      >
        {/* This season, then the competition it belongs to: tap for its page, hold to rename */}
        {series && series.seasons.length > 1 && (
          <View style={styles.seasonRow}>
            <View style={[styles.seasonChip, styles.seasonChipCurrent]}>
              <Text style={[styles.seasonChipText, styles.seasonChipTextCurrent]} numberOfLines={1}>{tournamentName}</Text>
            </View>
            <TouchableOpacity
              style={[styles.seasonChip, styles.seriesChip]}
              onPress={() => navigation.navigate('Series', { tournamentId: tournament?.id || tournamentId, seriesName: series.seriesName })}
              onLongPress={isCreator ? () => { setRenameSeriesError(''); setSeriesNameDraft(series.seriesName); } : undefined}
              delayLongPress={500}
              activeOpacity={0.7}
              accessibilityLabel={`${series.seriesName}: all seasons and stats${isCreator ? '. Hold to rename' : ''}`}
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
            <Text style={styles.leaderEyebrow}>{isCompleted ? 'WINNER' : 'LEADING'}</Text>
            <Text style={styles.leaderName} numberOfLines={1}>{leader.player.username}</Text>
            <Text style={styles.leaderMeta}>
              {format.bestOf ? `Best ${plural(leader.roundsCounted, 'round')}` : plural(leader.roundsCounted, 'round')} · {plural(leader.birdies, 'birdie')}
            </Text>
          </View>
          <View style={styles.leaderScoreBlock}>
            <Text style={styles.leaderScore}>{formatValue(leader.value, format)}</Text>
            <Text style={styles.leaderScoreLabel}>
              {format.scoring === 'stableford' ? (format.bestOf ? 'avg points' : 'points') : format.scoring === 'net' ? (format.bestOf ? 'avg net to par' : 'net to par') : (format.bestOf ? 'avg to par' : 'to par')}
            </Text>
          </View>
        </View>
      )}

      <View style={styles.body}>
        {!!shareMessage && <Text style={styles.shareMessage}>{shareMessage}</Text>}

        {!!loadError && (
          <View style={styles.loadErrorBox}>
            <Text style={styles.loadErrorText}>{loadError}</Text>
            <Button label={isLoadingTournament ? 'Loading...' : 'Try again'} onPress={loadTournamentData} style={{ alignSelf: 'flex-start' }} />
          </View>
        )}

        {/* Straight after creating: the two things to do next */}
        {justCreated && tournament && (tournament.players || []).length <= 1 && (
          <View style={styles.welcomeBox}>
            <Text style={styles.welcomeTitle}>Tournament created</Text>
            <Text style={styles.welcomeText}>
              Add the courses you'll play, then invite your group. They join with the code {tournament.id} or the invite link.
            </Text>
            <Button label="Invite players" icon="share" onPress={shareTournament} />
          </View>
        )}

        {tournament && (
          <View style={styles.section}>
            <SectionHeader
              title="STANDINGS"
              action={courses.length > 0 ? 'Full leaderboard ›' : undefined}
              onAction={() => navigation.navigate('FullLeaderboard', {
                tournament,
                courses,
                tournamentId: tournament?.id || tournamentId,
                tournamentName,
              })}
            />
            <View style={styles.card}>
              {chasers.map((st, index) => (
                <View key={st.player.id} style={[styles.standRow, index < chasers.length - 1 && styles.rowDivider]}>
                  <Text style={styles.standRank}>{st.value !== null ? index + (leader ? 2 : 1) : '–'}</Text>
                  <Text style={styles.standName} numberOfLines={1}>{st.player.username}</Text>
                  <View style={styles.standRight}>
                    <Text style={styles.standAvg}>{formatValue(st.value, format)}</Text>
                    <Text style={styles.standSub}>
                      {st.value !== null ? countedText(st.roundsCounted, format) : st.rounds.some(Boolean) ? 'in progress' : 'no rounds yet'}
                    </Text>
                  </View>
                </View>
              ))}
              {chasers.length === 0 && (
                <Text style={styles.cardEmpty}>{leader ? 'Only one player so far' : 'No players have joined yet'}</Text>
              )}
            </View>
            <View style={styles.formatRow}>
              <Text style={styles.formatText}>
                {describeFormat(format)}{!leader && courses.length > 0 ? '. Rankings start once someone finishes a round.' : ''}
              </Text>
              {isCreator && (
                <TouchableOpacity
                  style={styles.formatChange}
                  onPress={() => { setFormatError(''); setFormatDraft(format); }}
                  accessibilityLabel="Change how the tournament is scored"
                >
                  <Text style={styles.formatChangeText}>Change</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {activeScorecards.length > 0 && (
          <View style={styles.section}>
            <SectionHeader title="IN PLAY" />
            {activeScorecards.map((sc: any) => (
              <View key={sc.id} style={[styles.card, styles.inPlayCard]}>
                <TouchableOpacity style={{ flex: 1 }} onPress={() => openGroupScorecard(sc)} activeOpacity={0.75}>
                  <Text style={styles.inPlayCourse}>{sc.courseName}</Text>
                  <Text style={styles.inPlayPlayers} numberOfLines={2}>{Object.values(sc.playerNames).join(', ')}</Text>
                </TouchableOpacity>
                <Button label="Resume" onPress={() => openGroupScorecard(sc)} style={styles.resumeButton} />
              </View>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <SectionHeader
            title="COURSES"
            action={isCreator && courses.length > 0 ? (managing ? 'Done' : 'Manage') : undefined}
            onAction={() => setManaging(m => !m)}
          />
          {isLoadingTournament && courses.length === 0 ? (
            <View style={[styles.card, styles.emptyState]}>
              <Text style={styles.emptySubtext}>Loading...</Text>
            </View>
          ) : courses.length === 0 ? (
            <View style={[styles.card, styles.emptyState]}>
              <Icon name="flag" size={28} color={colors.brass} />
              <Text style={styles.emptyText}>No courses yet</Text>
              <Text style={styles.emptySubtext}>Add each course you'll play in this tournament</Text>
              {!!tournament && (
                <Button label="Add your first course" icon="plus" onPress={openAddCourseModal} style={styles.emptyAddButton} />
              )}
            </View>
          ) : (
            <View style={styles.card}>
              {courses.map(renderCourse)}
            </View>
          )}
          {!!tournament && courses.length > 0 && !isCompleted && (
            <Button variant="quiet" icon="plus" label="Add a course" onPress={openAddCourseModal} style={styles.addCourseButton} />
          )}
        </View>

        <View style={styles.actions}>
          {isCreator && isCompleted && isLatestSeason && (
            <Button label="Renew for next season" icon="refresh-cw" onPress={openRenewModal} />
          )}
          {isCreator && !isCompleted && (series?.pastPlayers.length || 0) > 0 && (
            <Button
              variant="secondary"
              label={`Add players from previous seasons (${series?.pastPlayers.length})`}
              onPress={() => setShowPastPlayersModal(true)}
            />
          )}
          {isCreator && (
            isCompleted
              ? <Button variant="secondary" icon="mail" label="Email results" onPress={() => setShowEndModal(true)} />
              : <Button variant="danger" icon="flag" label="End tournament" onPress={() => setShowEndModal(true)} />
          )}
        </View>
      </View>

      {/* Rename the competition */}
      <Modal visible={seriesNameDraft !== null} animationType="slide" transparent onRequestClose={() => setSeriesNameDraft(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Rename competition</Text>
            <Text style={styles.modalSubtitle}>The name for all its seasons together, e.g. "LIT" for LIT 2026 and LIT 2027.</Text>
            <TextInput
              style={styles.urlInput}
              value={seriesNameDraft || ''}
              onChangeText={setSeriesNameDraft}
              onSubmitEditing={renameSeries}
              maxLength={60}
              autoFocus
              placeholder="Competition name"
              placeholderTextColor={colors.placeholder}
            />
            {!!renameSeriesError && <Text style={[styles.endError, { marginBottom: 12 }]}>{renameSeriesError}</Text>}
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalCancelButton} onPress={() => setSeriesNameDraft(null)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalAddButton, (isRenamingSeries || !(seriesNameDraft || '').trim()) && styles.disabledButton]}
                onPress={renameSeries}
                disabled={isRenamingSeries || !(seriesNameDraft || '').trim()}
              >
                <Text style={styles.modalAddText}>{isRenamingSeries ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Scoring format (creator) */}
      <Modal visible={!!formatDraft} animationType="slide" transparent onRequestClose={() => setFormatDraft(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxHeight: '90%' }]}>
            <ScrollView>
              <Text style={styles.modalTitle}>Scoring</Text>
              <Text style={styles.modalSubtitle}>Only the leaderboards change. Every score already entered stays as it is.</Text>
              {formatDraft && <FormatPicker value={formatDraft} onChange={setFormatDraft} />}
              {!!formatError && <Text style={[styles.endError, { marginTop: 12 }]}>{formatError}</Text>}
              <View style={[styles.modalActions, { marginTop: 18 }]}>
                <TouchableOpacity style={styles.modalCancelButton} onPress={() => setFormatDraft(null)}>
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.modalAddButton, isSavingFormat && styles.disabledButton]} onPress={saveFormat} disabled={isSavingFormat}>
                  <Text style={styles.modalAddText}>{isSavingFormat ? 'Saving...' : 'Save'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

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
                        <Text style={{ color: colors.danger, fontSize: 16, paddingHorizontal: 8 }}>✕</Text>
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
                {(['none', 'topX', 'team', 'match'] as const).map(type => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.sideGameOption, sideGameType === type && styles.sideGameOptionSelected]}
                    onPress={() => setSideGameType(type)}
                  >
                    <View style={[styles.sideGameRadio, sideGameType === type && styles.sideGameRadioSelected]} />
                    <Text style={[styles.sideGameOptionText, sideGameType === type && styles.sideGameOptionTextSelected]}>
                      {type === 'none' ? 'None' : type === 'topX' ? 'Top X' : type === 'team' ? 'Team Game' : 'Match Play'}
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
                {(sideGameType === 'team' || sideGameType === 'match') && (
                  <View style={styles.sideGameConfig}>
                    <Text style={styles.sideGameConfigLabel}>{sideGameType === 'match' ? 'PICK SIDES' : 'ASSIGN TEAMS'}</Text>
                    {sideGameType === 'match' && (
                      <Text style={styles.sideGameMatchNote}>
                        One a side for singles, two a side for better ball. Lower net score wins each hole. Anyone without a side sits the match out (tap again to clear).
                      </Text>
                    )}
                    {sideGameType === 'match' && (
                      <>
                        <Text style={styles.sideGameConfigLabel}>HANDICAP ALLOWANCE</Text>
                        <View style={[styles.sideGameXRow, { marginBottom: 12 }]}>
                          {MATCH_ALLOWANCES.map(pct => (
                            <TouchableOpacity
                              key={pct}
                              style={[styles.sideGameXBtn, matchAllowance === pct && styles.sideGameXBtnSelected]}
                              onPress={() => setMatchAllowance(pct)}
                            >
                              <Text style={[styles.sideGameXBtnText, matchAllowance === pct && styles.sideGameXBtnTextSelected]}>{pct}%</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </>
                    )}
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
                              onPress={() => setTeamAssignments(prev => {
                                // In match play, tapping your side again takes you out of the match
                                if (sideGameType === 'match' && prev[player.id] === team) {
                                  const next = { ...prev };
                                  delete next[player.id];
                                  return next;
                                }
                                return { ...prev, [player.id]: team };
                              })}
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
    backgroundColor: colors.ground,
  },
  scrollContent: {
    paddingBottom: 40,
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
  disabledButton: {
    opacity: 0.4,
  },

  // Header extras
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

  // Leader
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

  // Messages
  shareMessage: {
    marginTop: 14,
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  loadErrorBox: {
    marginTop: 18,
    padding: 16,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    gap: 12,
  },
  loadErrorText: {
    color: colors.danger,
    fontSize: 14,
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

  // Standings
  standRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 58,
  },
  standRank: {
    width: 22,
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

  // In play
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

  // Courses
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
  textButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  textButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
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

  // Bottom actions
  actions: {
    marginTop: 30,
    gap: 10,
  },

  // Modals
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: colors.surface,
    margin: 20,
    padding: 24,
    borderRadius: radius.lg,
    width: '90%',
    maxWidth: 420,
  },
  modalTitle: {
    fontFamily: fonts.display,
    fontSize: 30,
    fontWeight: '600',
    color: colors.ink,
    marginBottom: 6,
  },
  modalSubtitle: {
    fontSize: 14,
    color: colors.muted,
    marginBottom: 18,
    lineHeight: 20,
  },
  urlInput: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    padding: 12,
    fontSize: 15,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.ground,
    marginBottom: 12,
    minHeight: 48,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
  },
  modalCancelButton: {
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
    fontSize: 15,
    fontWeight: '600',
  },
  modalAddButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  modalAddText: {
    color: colors.cream,
    fontSize: 15,
    fontWeight: '600',
  },
  endError: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 18,
  },
  modeSwitch: {
    minHeight: 40,
    justifyContent: 'center',
    marginBottom: 8,
  },
  modeSwitchText: {
    color: colors.brass,
    fontSize: 14,
    fontWeight: '600',
  },
  holeCountRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  teeSelectionButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  teeSelectionButtonSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  teeSelectionButtonText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.muted,
  },
  teeSelectionButtonTextSelected: {
    color: colors.cream,
  },
  pastCoursesLabel: {
    fontSize: 11,
    letterSpacing: 2.5,
    fontWeight: '600',
    color: colors.muted,
    marginTop: 6,
    marginBottom: 8,
  },
  pastCourseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunk,
    marginBottom: 6,
  },
  pastCourseName: {
    fontSize: 15,
    fontWeight: '500',
    color: colors.ink,
  },
  pastCourseMeta: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  pastCourseAction: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
  },
  selectAllButton: {
    alignSelf: 'flex-end',
    minHeight: 36,
    justifyContent: 'center',
    marginBottom: 6,
  },
  selectAllText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.brass,
  },
  playerSelectRow: {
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
  playerSelectRowSelected: {
    borderColor: colors.green,
    backgroundColor: colors.greenSoft,
  },
  playerSelectCheck: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerSelectCheckSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  playerSelectCheckMark: {
    color: colors.cream,
    fontSize: 13,
    fontWeight: '700',
  },
  playerSelectName: {
    fontSize: 15,
    color: colors.ink,
  },
  playerSelectNameSelected: {
    fontWeight: '600',
  },
  sideGameOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.hairline,
    marginBottom: 6,
  },
  sideGameOptionSelected: {
    borderColor: colors.green,
    backgroundColor: colors.greenSoft,
  },
  sideGameRadio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
  },
  sideGameRadioSelected: {
    borderWidth: 6,
    borderColor: colors.green,
  },
  sideGameOptionText: {
    fontSize: 15,
    color: colors.ink,
  },
  sideGameOptionTextSelected: {
    fontWeight: '600',
  },
  sideGameConfig: {
    marginTop: 8,
    padding: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunk,
  },
  sideGameConfigLabel: {
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: '600',
    color: colors.muted,
    marginBottom: 10,
  },
  sideGameMatchNote: {
    fontSize: 12,
    color: colors.muted,
    lineHeight: 17,
    marginBottom: 8,
  },
  sideGameXRow: {
    flexDirection: 'row',
    gap: 8,
  },
  sideGameXBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideGameXBtnSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  sideGameXBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.muted,
  },
  sideGameXBtnTextSelected: {
    color: colors.cream,
  },
  teamAssignRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
  },
  teamAssignName: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  teamBtnRow: {
    flexDirection: 'row',
    gap: 6,
  },
  teamBtn: {
    width: 44,
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  teamBtnSelected: {
    backgroundColor: colors.green,
    borderColor: colors.green,
  },
  teamBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  teamBtnTextSelected: {
    color: colors.cream,
  },
  editHoleHeader: {
    flexDirection: 'row',
    gap: 12,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  editHoleHeaderText: {
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
  editHoleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  editHoleNumber: {
    width: 40,
    textAlign: 'center',
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '600',
    color: colors.green,
  },
  editHoleInput: {
    width: 60,
    height: 42,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    textAlign: 'center',
    fontSize: 16,
    fontFamily: fonts.body,
    color: colors.ink,
    backgroundColor: colors.ground,
  },
});
