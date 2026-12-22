import { useEffect, useState } from 'react';

// Score and handicap saves go through this outbox so a bad signal on the course never loses one:
// - each key (a player's hole or handicap) keeps only its latest value
// - saves for a key are sent one at a time, so an older value can never land last
// - anything unsent is kept in localStorage and retried until the server accepts or rejects it

type Entry = { url: string; body: any; token: string };

export type OutboxState = {
  pendingKeys: string[];   // queued or sending
  failedKeys: string[];    // last attempt failed; retried automatically
  authExpired: boolean;    // the failures were 401s, so the user needs to sign in again
  rejection: { key: string; message: string } | null; // the server refused a save and it was dropped
};

const STORAGE_KEY = 'golf_score_outbox';
const RETRY_DELAY_MS = 15000;

const getStorage = () => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch (_) {
    return null;
  }
};

const loadEntries = (): { [key: string]: Entry } => {
  try {
    return JSON.parse(getStorage()?.getItem(STORAGE_KEY) || '{}');
  } catch (_) {
    return {};
  }
};

let entries = loadEntries();
const inFlight = new Set<string>();
const failed = new Set<string>();
let authExpired = false;
let rejection: OutboxState['rejection'] = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
let whenSaved: ((key: string) => void) | null = null;
export const onSaved = (listener: (key: string) => void) => { whenSaved = listener; };

const persist = () => {
  try {
    getStorage()?.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch (_) {}
};

const notify = () => listeners.forEach(listener => listener());

const scheduleRetry = () => {
  if (!retryTimer) {
    retryTimer = setTimeout(() => {
      retryTimer = null;
      retryAll();
    }, RETRY_DELAY_MS);
  }
};

// Use the newest login token, in case the user signed in again after the save was queued
const tokenFor = (entry: Entry) => {
  try {
    return getStorage()?.getItem('golf_token') || entry.token;
  } catch (_) {
    return entry.token;
  }
};

const send = async (key: string): Promise<void> => {
  const entry = entries[key];
  // A running send checks for a newer value when it finishes
  if (!entry || inFlight.has(key)) return;
  inFlight.add(key);
  notify();
  try {
    const response = await fetch(entry.url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenFor(entry)}` },
      body: JSON.stringify(entry.body),
    });
    const data = await response.json().catch(() => ({}));
    if (response.ok && data.success) {
      failed.delete(key);
      if (failed.size === 0) authExpired = false;
      if (entries[key] === entry) delete entries[key];
      whenSaved?.(key);
    } else if (response.status === 401 || response.status === 429 || response.status >= 500) {
      failed.add(key);
      authExpired = response.status === 401;
      scheduleRetry();
    } else {
      // The server refused this value (e.g. the tournament has ended), so retrying won't help
      failed.delete(key);
      if (entries[key] === entry) delete entries[key];
      rejection = { key, message: data.error || 'The score could not be saved' };
    }
  } catch (_) {
    // Offline, or the server couldn't be reached
    failed.add(key);
    scheduleRetry();
  } finally {
    inFlight.delete(key);
    persist();
    notify();
  }
  // A newer value was queued while this one was sending
  if (entries[key] && entries[key] !== entry && !failed.has(key)) send(key);
};

const retryAll = () => Object.keys(entries).forEach(key => send(key));

export const queueSave = (key: string, url: string, body: any, token: string) => {
  entries[key] = { url, body, token };
  persist();
  send(key);
  notify();
};

// Saves that haven't reached the server yet, so screens can show them after reloading
export const pendingSaves = (): { key: string; body: any }[] => Object.entries(entries).map(([key, entry]) => ({ key, body: entry.body }));

export const retryNow = () => {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
  retryAll();
};

export const dismissRejection = () => {
  rejection = null;
  notify();
};

const snapshot = (): OutboxState => ({
  pendingKeys: Object.keys(entries),
  failedKeys: [...failed],
  authExpired,
  rejection,
});

export const useOutbox = (): OutboxState => {
  const [state, setState] = useState(snapshot);
  useEffect(() => {
    const listener = () => setState(snapshot());
    listeners.add(listener);
    listener();
    return () => { listeners.delete(listener); };
  }, []);
  return state;
};

// Resume saves left over from a previous visit, and retry as soon as the connection comes back
if (Object.keys(entries).length > 0) setTimeout(retryAll, 1000);
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('online', retryNow);
}
