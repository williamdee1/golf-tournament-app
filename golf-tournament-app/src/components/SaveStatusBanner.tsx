import React from 'react';
import { View, StyleSheet } from 'react-native';
import Text from './Text';
import { Button } from './ui';
import { colors } from '../theme';
import { plural } from '../utils/courses';
import { useOutbox, retryNow, dismissRejection } from '../services/scoreOutbox';

// Shown on scoring screens whenever a score hasn't reached the server
export default function SaveStatusBanner() {
  const { failedKeys, authExpired, rejection } = useOutbox();
  if (!rejection && failedKeys.length === 0) return null;

  const waiting = plural(failedKeys.length, 'score');
  const message = rejection
    ? rejection.message
    : authExpired
    ? `${waiting} not saved: your login has expired. Sign out and back in to save ${failedKeys.length === 1 ? 'it' : 'them'}.`
    : `No connection. ${waiting} kept on this phone, and will be sent when you're back online.`;

  return (
    <View style={[styles.banner, rejection && styles.bannerError]}>
      <Text style={[styles.text, rejection && { color: colors.danger }]}>{message}</Text>
      <Button variant="secondary" label={rejection ? 'OK' : 'Retry'} onPress={rejection ? dismissRejection : retryNow} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.brassSoft,
    borderBottomWidth: 1,
    borderBottomColor: colors.brassLight,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  bannerError: {
    backgroundColor: colors.dangerSoft,
    borderBottomColor: colors.danger,
  },
  text: {
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
    color: colors.ink,
  },
  button: {
    minHeight: 44,
  },
});
