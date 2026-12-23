import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import HomeScreen from './src/screens/HomeScreen';
import CreateTournament from './src/screens/CreateTournament';
import TournamentDetail from './src/screens/TournamentDetail';
import LoginScreen from './src/screens/LoginScreen';
import CourseScorecard from './src/screens/CourseScorecard';
import GroupScorecard from './src/screens/GroupScorecard';
import FullLeaderboard from './src/screens/FullLeaderboard';
import RoundLeaderboard from './src/screens/RoundLeaderboard';
import SeriesScreen from './src/screens/SeriesScreen';
import PlayerStats from './src/screens/PlayerStats';
import DialogHost from './src/components/DialogHost';
import { clearSavedTournaments } from './src/services/tournamentStore';
import { startOfflineSupport } from './src/services/webApp';
import { colors } from './src/theme';

const isWeb = typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';

startOfflineSupport();

type HistoryState = { appNav: true; screen: string; params: any; index: number };

// On the web every screen is a browser history entry holding the screen and its params, so the
// browser's back/forward buttons, a page refresh and the app's own Back button all agree.
const currentHistoryState = (): HistoryState | null =>
  isWeb && window.history.state?.appNav ? window.history.state : null;

export default function App() {
  const [currentScreen, setCurrentScreen] = useState('home');
  const [screenParams, setScreenParams] = useState({});
  // Back stack for native; on the web the browser's history is the back stack
  const [screenHistory, setScreenHistory] = useState<Array<{screen: string, params: any}>>([]);
  const [user, setUser] = useState<any>(null);
  const [sessionToken, setSessionToken] = useState('');
  // Track whether initial session restore has run
  const [sessionRestored, setSessionRestored] = useState(false);
  // Tournament ID from a shared link (?tournament=ABC123), opened once the user is logged in
  const linkedTournamentIdRef = useRef<string | null>(null);

  const showScreen = (screen: string, params: any) => {
    setCurrentScreen(screen);
    setScreenParams(params || {});
  };

  // Shows a screen without adding a Back step
  const replaceScreen = (screen: string, params: any) => {
    if (isWeb) {
      const index = currentHistoryState()?.index || 0;
      window.history.replaceState({ appNav: true, screen, params: params || {}, index }, '', window.location.pathname);
    }
    showScreen(screen, params);
  };

  const openLinkedTournament = () => {
    const params = { tournamentId: linkedTournamentIdRef.current, tournamentName: '' };
    linkedTournamentIdRef.current = null;
    replaceScreen('TournamentDetail', params);
  };

  // Restore session from localStorage on first load
  useEffect(() => {
    if (isWeb) {
      try {
        linkedTournamentIdRef.current = new URLSearchParams(window.location.search).get('tournament');
      } catch (_) {}
      const restored = currentHistoryState();
      try {
        const storedUser = localStorage.getItem('golf_user');
        const storedToken = localStorage.getItem('golf_token');
        if (storedUser && storedToken) {
          setUser(JSON.parse(storedUser));
          setSessionToken(storedToken);
          if (linkedTournamentIdRef.current) {
            openLinkedTournament();
          } else if (restored && restored.screen !== 'login') {
            // A refresh keeps the screen the user was on
            showScreen(restored.screen, restored.params);
          }
        }
      } catch (_) {}
      // Mark this entry as the app's, and drop any ?tournament= so a refresh doesn't re-open the link
      if (!currentHistoryState()) {
        window.history.replaceState({ appNav: true, screen: 'home', params: {}, index: 0 }, '', window.location.pathname);
      } else if (window.location.search) {
        window.history.replaceState(window.history.state, '', window.location.pathname);
      }
    }
    setSessionRestored(true);
  }, []);

  // Browser back/forward: show whichever screen that history entry holds
  useEffect(() => {
    if (!isWeb) return;

    const handlePopState = (event: PopStateEvent) => {
      const state = event.state?.appNav ? event.state : null;
      showScreen(state?.screen || 'home', state?.params || {});
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const handleLogin = (userData: any, token: string) => {
    // Another person's tournaments shouldn't show, even for a moment
    if (userData.id !== user?.id) clearSavedTournaments();
    if (isWeb) {
      try {
        localStorage.setItem('golf_user', JSON.stringify(userData));
        localStorage.setItem('golf_token', token);
      } catch (_) {}
    }
    setUser(userData);
    setSessionToken(token);
    setScreenHistory([]);
    if (linkedTournamentIdRef.current) {
      openLinkedTournament();
    } else {
      replaceScreen('home', {});
    }
  };

  const handleLogout = () => {
    clearSavedTournaments();
    if (isWeb) {
      try {
        localStorage.removeItem('golf_user');
        localStorage.removeItem('golf_token');
      } catch (_) {}
    }
    setUser(null);
    setSessionToken('');
    setScreenHistory([]);
    replaceScreen('login', {});
  };

  const navigation = {
    navigate: (screen: string, params?: any) => {
      if (isWeb) {
        const index = (currentHistoryState()?.index || 0) + 1;
        window.history.pushState({ appNav: true, screen, params: params || {}, index }, '');
      } else {
        setScreenHistory(prev => [...prev, { screen: currentScreen, params: screenParams }]);
      }
      showScreen(screen, params);
    },
    replace: replaceScreen,
    goBack: () => {
      if (isWeb) {
        if ((currentHistoryState()?.index || 0) > 0) {
          window.history.back(); // the popstate handler shows the previous screen
        } else {
          replaceScreen('home', {});
        }
        return;
      }
      if (screenHistory.length > 0) {
        const prev = screenHistory[screenHistory.length - 1];
        setScreenHistory(h => h.slice(0, -1));
        showScreen(prev.screen, prev.params);
      } else {
        showScreen('home', {});
      }
    }
  };

  // Don't render until we've checked localStorage (avoids login flash on refresh)
  if (!sessionRestored) return null;

  const renderScreen = () => {
    if (!user) {
      return <LoginScreen onLogin={handleLogin} invited={!!linkedTournamentIdRef.current} />;
    }

    switch (currentScreen) {
      case 'CreateTournament':
        return <CreateTournament navigation={navigation} sessionToken={sessionToken} />;
      case 'TournamentDetail':
        // Keyed so moving between seasons of a tournament starts the screen afresh
        return <TournamentDetail key={(screenParams as any).tournamentId} navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      case 'CourseScorecard':
        return <CourseScorecard navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      case 'GroupScorecard':
        return <GroupScorecard navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      case 'FullLeaderboard':
        return <FullLeaderboard navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      case 'Series':
        return <SeriesScreen navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      case 'RoundLeaderboard':
        return <RoundLeaderboard navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      case 'PlayerStats':
        return <PlayerStats key={(screenParams as any).playerId} navigation={navigation} route={{ params: screenParams }} user={user} sessionToken={sessionToken} />;
      default:
        return <HomeScreen navigation={navigation} user={user} sessionToken={sessionToken} onLogout={handleLogout} onSwitchAccount={handleLogin} />;
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.page}>
        {renderScreen()}
      </View>
      <DialogHost />
      <StatusBar style="light" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E8E2D3',
  },
  // On a wide (desktop) browser keep the app phone-to-tablet width rather than stretching
  page: {
    flex: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    backgroundColor: colors.ground,
  },
});
