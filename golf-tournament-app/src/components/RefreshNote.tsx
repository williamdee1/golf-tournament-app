import React from 'react';
import { StyleSheet } from 'react-native';
import Text from './Text';
import { LoadError } from '../services/tournamentStore';
import { colors } from '../theme';

const timeOf = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// How fresh the scores on screen are. They update by themselves, so this only stands out when they can't.
export default function RefreshNote({ loadedAt, error, live }: { loadedAt: number | null; error: LoadError | null; live: boolean }) {
  if (!loadedAt) return null;
  if (error) return <Text style={[styles.text, { color: colors.danger }]}>No connection. These are the scores as of {timeOf(loadedAt)}.</Text>;
  return live ? <Text style={styles.text}>Updates every 30 seconds. Last checked {timeOf(loadedAt)}.</Text> : null;
}

const styles = StyleSheet.create({
  text: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 8,
    paddingHorizontal: 6,
  },
});
