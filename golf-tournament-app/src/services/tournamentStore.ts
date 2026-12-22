import { useCallback, useEffect, useReducer, useState } from 'react';
import { API_ENDPOINTS } from '../config/api';
import { onSaved, pendingSaves, queueSave, useOutbox } from './scoreOutbox';
import { readStored, removeStored, writeStored } from './deviceStorage';
import { NO_CONNECTION } from './api';

// The tournaments this device has loaded, shared by every screen:
// - a screen shows the last copy straight away, then the latest once it arrives, and keeps it up to date
// - copies are kept on the device, so a round can be opened and scored with no signal
// - scores entered here show in every screen at once, including ones still waiting to reach the server

const REFRESH_MS = 30000;
const KEEP = 8;
const INDEX_KEY = 'golf_saved_tournaments'; // ids, most recently used first
const HOME_KEY = 'golf_saved_home';
const copyKey = (id: string) => `golf_saved_tournament_${id}`;

type Saved = { tournament: any; loadedAt: number };
export type LoadError = { status: number; message: string };

const loaded = new Map<string, Saved>();
const listeners = new Set<() => void>();
const loading = new Map<string, Promise<LoadError | null>>();
const lastReply = new Map<string, string>(); // the server's last reply, to spot when nothing has changed
const editedAt = new Map<string, number>(); // when this device last changed something

// A copy requested before a score was saved may not have that score in it
onSaved(key => editedAt.set(key.split('|')[1], Date.now()));

const notify = () => listeners.forEach(listener => listener());

const get = (id: string): Saved | null => {
  if (!loaded.has(id)) {
    const saved = readStored<Saved | null>(copyKey(id), null);
    if (saved?.tournament) loaded.set(id, { ...saved, tournament: withPendingSaves(saved.tournament) });
  }
  return loaded.get(id) || null;
};

const put = (tournament: any, loadedAt: number) => {
  const { id } = tournament;
  const saved = { tournament: withPendingSaves(tournament), loadedAt };
  loaded.set(id, saved);
  writeStored(copyKey(id), saved);
  const ids = [id, ...readStored<string[]>(INDEX_KEY, []).filter(other => other !== id)];
  ids.slice(KEEP).forEach(old => removeStored(copyKey(old)));
  writeStored(INDEX_KEY, ids.slice(0, KEEP));
  notify();
};

const forget = (id: string) => {
  loaded.delete(id);
  lastReply.delete(id);
  removeStored(copyKey(id));
  writeStored(INDEX_KEY, readStored<string[]>(INDEX_KEY, []).filter(other => other !== id));
  notify();
};

// Forgets everything, when someone signs out or signs in as someone else
export const clearSavedTournaments = () => {
  readStored<string[]>(INDEX_KEY, []).forEach(id => removeStored(copyKey(id)));
  removeStored(INDEX_KEY);
  removeStored(HOME_KEY);
  loaded.clear();
  lastReply.clear();
};

// A copy of the object with the value at the path set (or removed, for null)
const setIn = (object: any, [key, ...rest]: (string | number)[], value: any): any => {
  const copy = Array.isArray(object) ? [...object] : { ...(object || {}) };
  if (rest.length > 0) copy[key] = setIn(copy[key], rest, value);
  else if (value === null) delete copy[key];
  else copy[key] = value;
  return copy;
};

// Outbox keys, one per player per hole plus one for their handicap ("hcp"). Guests' scores are kept on
// the scorecard; everyone else's are kept per course.
export const isGuest = (playerId: string) => playerId.startsWith('guest_');
const HANDICAP = 'hcp';
export const saveKeyPrefix = (tournamentId: string, courseId: string, scorecardId: string, playerId: string) =>
  isGuest(playerId) ? `guest|${tournamentId}|${scorecardId}|${playerId}|` : `score|${tournamentId}|${courseId}|${playerId}|`;

// Adds the scores and handicaps from this device that haven't reached the server yet
function withPendingSaves(tournament: any) {
  let result = tournament;
  pendingSaves().forEach(({ key, body }) => {
    const [kind, tournamentId, place, playerId, hole] = key.split('|');
    if (tournamentId !== tournament.id) return;
    const isHandicap = hole === HANDICAP;
    const value = isHandicap ? body.courseHandicap : body.score;
    if (kind === 'guest') {
      const index = (result.scorecards || []).findIndex((sc: any) => sc.id === place);
      if (index === -1) return;
      result = setIn(result, ['scorecards', index, isHandicap ? 'guestHandicaps' : 'guestScores', playerId, ...(isHandicap ? [] : [hole])], value);
    } else {
      result = setIn(result, [isHandicap ? 'handicaps' : 'scores', playerId, place, ...(isHandicap ? [] : [hole])], value);
    }
  });
  return result;
}

// Replaces a tournament with the copy a change on this device got back from the server
export const setTournament = (tournament: any) => {
  editedAt.set(tournament.id, Date.now());
  lastReply.delete(tournament.id);
  put(tournament, Date.now());
};

type ScoreTarget = { tournamentId: string; courseId: string; scorecardId?: string; playerId: string; sessionToken: string };

const save = (target: ScoreTarget, hole: string, url: string, body: any) => {
  const { tournamentId, courseId, scorecardId = '', playerId, sessionToken } = target;
  editedAt.set(tournamentId, Date.now());
  lastReply.delete(tournamentId);
  queueSave(saveKeyPrefix(tournamentId, courseId, scorecardId, playerId) + hole, url, body, sessionToken);
  const saved = get(tournamentId);
  if (saved) put(saved.tournament, saved.loadedAt);
};

// Saves a score (null clears the hole). It shows straight away, and the outbox gets it to the server.
export const saveScore = (target: ScoreTarget, holeNumber: number, score: number | null) => {
  const { tournamentId, courseId, scorecardId = '', playerId } = target;
  if (isGuest(playerId)) save(target, String(holeNumber), API_ENDPOINTS.saveGuestScore(tournamentId, scorecardId, holeNumber), { guestId: playerId, score });
  else save(target, String(holeNumber), API_ENDPOINTS.saveScore(tournamentId, courseId, holeNumber), { score, targetPlayerId: playerId });
};

export const saveHandicap = (target: ScoreTarget, courseHandicap: number) => {
  const { tournamentId, courseId, scorecardId = '', playerId } = target;
  if (isGuest(playerId)) save(target, HANDICAP, API_ENDPOINTS.saveGuestHandicap(tournamentId, scorecardId), { guestId: playerId, courseHandicap });
  else save(target, HANDICAP, API_ENDPOINTS.saveHandicap(tournamentId, courseId), { courseHandicap, targetPlayerId: playerId });
};

const requestTournament = async (id: string, sessionToken: string): Promise<LoadError | null> => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const startedAt = Date.now();
    try {
      const response = await fetch(API_ENDPOINTS.tournamentDetail(id), { headers: { 'Authorization': `Bearer ${sessionToken}` } });
      const text = await response.text();
      // Something changed here while it was loading, so this copy may be older than the screen: ask again
      if (startedAt <= (editedAt.get(id) || 0)) continue;
      const saved = get(id);
      if (response.ok && saved && text === lastReply.get(id)) {
        saved.loadedAt = Date.now();
        return null;
      }
      let data: any = {};
      try { data = JSON.parse(text); } catch (_) {}
      if (response.ok && data.tournament) {
        put(data.tournament, Date.now());
        lastReply.set(id, text);
        return null;
      }
      // Deleted, or no longer a player in it
      if (response.status === 403 || response.status === 404) forget(id);
      if (response.status === 401) return { status: 401, message: 'Your login has expired. Go to the home screen to sign in again.' };
      return { status: response.status, message: data.error || 'Could not load the tournament. Please try again.' };
    } catch (_) {
      return { status: 0, message: NO_CONNECTION };
    }
  }
  return null;
};

// Loads the latest copy. Screens asking at the same time share one request.
export const loadTournament = (id: string, sessionToken: string): Promise<LoadError | null> => {
  const running = loading.get(id);
  if (running) return running;
  const request = requestTournament(id, sessionToken).finally(() => loading.delete(id));
  loading.set(id, request);
  return request;
};

export const savedTournament = (id: string): any => get(id)?.tournament || null;

// Calls back every so often while the app is on screen, and as soon as it's looked at again or gets signal
export const useAutoRefresh = (refresh: () => void, active = true) => {
  useEffect(() => {
    if (!active) return;
    const isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';
    const refreshIfVisible = () => { if (isVisible()) refresh(); };
    const timer = setInterval(refreshIfVisible, REFRESH_MS);
    const isWeb = typeof document !== 'undefined' && !!document.addEventListener;
    if (isWeb) {
      document.addEventListener('visibilitychange', refreshIfVisible);
      window.addEventListener('online', refreshIfVisible);
    }
    return () => {
      clearInterval(timer);
      if (isWeb) {
        document.removeEventListener('visibilitychange', refreshIfVisible);
        window.removeEventListener('online', refreshIfVisible);
      }
    };
  }, [refresh, active]);
};

export const useTournament = (id: string, sessionToken = '') => {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);
  const { rejection } = useOutbox();
  const saved = get(id);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(await loadTournament(id, sessionToken));
    setIsLoading(false);
  }, [id, sessionToken]);

  useEffect(() => {
    listeners.add(rerender);
    refresh();
    return () => { listeners.delete(rerender); };
  }, [refresh]);

  useAutoRefresh(refresh, saved?.tournament.status !== 'completed');

  // The server refused a save (e.g. the scorecard has been submitted), so show what it actually has
  useEffect(() => {
    if (rejection) refresh();
  }, [rejection]);

  return { tournament: saved?.tournament || null, loadedAt: saved?.loadedAt || null, isLoading, error, refresh };
};

// The home screen's list, kept the same way
export const savedHome = () => readStored<any>(HOME_KEY, null);
export const saveHome = (data: any) => writeStored(HOME_KEY, data);
