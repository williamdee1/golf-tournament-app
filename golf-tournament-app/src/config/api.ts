// API Configuration

const DEVELOPMENT_API_URL = 'http://localhost:3001';
const PRODUCTION_API_URL = 'https://golf-production-2296.up.railway.app';

// Determine if we're in development based on multiple factors
const isDevelopment = 
  process.env.NODE_ENV === 'development' || 
  __DEV__ ||  // Expo/React Native specific
  (typeof window !== 'undefined' && window.location.hostname === 'localhost');

// Use development API only if explicitly in development mode
export const API_BASE_URL = isDevelopment ? DEVELOPMENT_API_URL : PRODUCTION_API_URL;

export const API_ENDPOINTS = {
  // Authentication
  login: `${API_BASE_URL}/api/auth/login`,
  me: `${API_BASE_URL}/api/auth/me`,
  register: `${API_BASE_URL}/api/auth/register`,
  authProviders: `${API_BASE_URL}/api/auth/providers`,
  socialLogin: `${API_BASE_URL}/api/auth/social`,
  linkExistingAccount: `${API_BASE_URL}/api/auth/link-existing`,

  // Tournaments
  tournaments: `${API_BASE_URL}/api/tournaments`,
  tournamentDetail: (id: string) => `${API_BASE_URL}/api/tournaments/${id}`,
  joinTournament: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/join`,
  tournamentInfo: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/info`,
  myTournaments: `${API_BASE_URL}/api/tournaments/mine`,
  tournamentName: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/name`,
  restoreTournament: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/restore`,
  tournamentPlayer: (id: string, playerId: string) => `${API_BASE_URL}/api/tournaments/${id}/players/${playerId}`,
  playerStats: (playerId: string) => `${API_BASE_URL}/api/tournaments/players/${playerId}/stats`,
  reorderCourses: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/reorder-courses`,
  endTournament: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/end`,
  tournamentSeries: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/series`,
  seriesName: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/series/name`,
  renewTournament: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/renew`,
  addPastPlayers: (id: string) => `${API_BASE_URL}/api/tournaments/${id}/players`,

  // Courses
  addCourse: (tournamentId: string) => `${API_BASE_URL}/api/tournaments/${tournamentId}/courses`,
  copyCourse: (tournamentId: string) => `${API_BASE_URL}/api/tournaments/${tournamentId}/courses/copy`,
  removeCourse: (tournamentId: string, courseId: string) => `${API_BASE_URL}/api/tournaments/${tournamentId}/courses/${courseId}`,
  restoreCourse: (tournamentId: string, courseId: string) => `${API_BASE_URL}/api/tournaments/${tournamentId}/courses/${courseId}/restore`,
  updateCourse: (tournamentId: string, courseId: string) => `${API_BASE_URL}/api/tournaments/${tournamentId}/courses/${courseId}`,
  setTee: (tournamentId: string, courseId: string) => `${API_BASE_URL}/api/tournaments/${tournamentId}/courses/${courseId}/tee`,

  // Scoring
  saveScore: (tournamentId: string, courseId: string, holeNumber: number) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scores/${courseId}/${holeNumber}`,
  saveHandicap: (tournamentId: string, courseId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/handicap/${courseId}`,

  // Group Scorecards
  createScorecard: (tournamentId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards`,
  deleteScorecard: (tournamentId: string, scorecardId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards/${scorecardId}`,
  tournamentFormat: (tournamentId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/format`,
  updateScorecard: (tournamentId: string, scorecardId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards/${scorecardId}`,
  submitScorecard: (tournamentId: string, scorecardId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards/${scorecardId}/submit`,
  unsubmitScorecard: (tournamentId: string, scorecardId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards/${scorecardId}/unsubmit`,
  saveGuestScore: (tournamentId: string, scorecardId: string, holeNumber: number) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards/${scorecardId}/guest-score/${holeNumber}`,
  saveGuestHandicap: (tournamentId: string, scorecardId: string) =>
    `${API_BASE_URL}/api/tournaments/${tournamentId}/scorecards/${scorecardId}/guest-handicap`,

  // Golf Course Data
  golfScrape: `${API_BASE_URL}/api/golf/scrape-url`
};

export default {
  API_BASE_URL,
  API_ENDPOINTS
};