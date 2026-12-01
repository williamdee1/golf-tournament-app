import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import Text from './Text';
import { useOutbox, retryNow, dismissRejection } from '../services/scoreOutbox';

// Shown on scoring screens whenever a score hasn't reached the server
export default function SaveStatusBanner() {
  const { failedKeys, authExpired, rejection } = useOutbox();
  if (!rejection && failedKeys.length === 0) return null;

  const count = failedKeys.length;
  const unsaved = `${count} score${count === 1 ? '' : 's'} not saved`;
  const message = rejection
    ? `Not saved: ${rejection.message}`
    : authExpired
    ? `${unsaved}: your login has expired. Sign out and back in to save them.`
    : `${unsaved} yet (no connection). Retrying automatically.`;

  return (
    <View style={[styles.banner, rejection && styles.bannerError]}>
      <Text style={styles.text}>{message}</Text>
      <TouchableOpacity style={[styles.button, rejection && styles.buttonError]} onPress={rejection ? dismissRejection : retryNow}>
        <Text style={styles.buttonText}>{rejection ? 'OK' : 'Retry'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff3e0',
    borderLeftWidth: 4,
    borderLeftColor: '#ef6c00',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  bannerError: {
    backgroundColor: '#ffebee',
    borderLeftColor: '#c62828',
  },
  text: {
    flex: 1,
    fontSize: 14,
    color: '#4e342e',
    lineHeight: 19,
  },
  button: {
    minHeight: 44,
    minWidth: 64,
    paddingHorizontal: 14,
    borderRadius: 4,
    backgroundColor: '#ef6c00',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonError: {
    backgroundColor: '#c62828',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
  },
});
