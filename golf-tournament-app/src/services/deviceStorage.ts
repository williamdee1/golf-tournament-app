// localStorage where there is one, ignoring failures (private browsing, a full disk)
const storage = (): Storage | null => {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch (_) {
    return null;
  }
};

export const readStored = <T>(key: string, fallback: T): T => {
  try {
    const text = storage()?.getItem(key);
    return text ? JSON.parse(text) : fallback;
  } catch (_) {
    return fallback;
  }
};

export const writeStored = (key: string, value: any) => {
  try {
    storage()?.setItem(key, JSON.stringify(value));
  } catch (_) {}
};

export const removeStored = (key: string) => {
  try {
    storage()?.removeItem(key);
  } catch (_) {}
};
