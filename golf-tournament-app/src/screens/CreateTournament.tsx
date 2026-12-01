import React, { useState } from 'react';
import { View, StyleSheet, TextInput, ScrollView } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, Button } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation } from '../navigation/types';
import FormatPicker from '../components/FormatPicker';
import { DEFAULT_FORMAT, TournamentFormat } from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  sessionToken?: string;
};

export default function CreateTournament({ navigation, sessionToken }: Props) {
  const [tournamentName, setTournamentName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');
  const [format, setFormat] = useState<TournamentFormat>(DEFAULT_FORMAT);

  // The tournament is saved straight away, so courses added next are saved as they're added
  const createTournament = async () => {
    const name = tournamentName.trim();
    if (!name || isCreating) return;
    setIsCreating(true);
    setError('');
    try {
      const response = await fetch(API_ENDPOINTS.tournaments, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${sessionToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, courses: [], format }),
      });
      const data = await response.json();
      if (data.success) {
        // Replace this screen so Back from the new tournament goes home, not back to this form
        navigation.replace('TournamentDetail', {
          tournamentId: data.tournament.id,
          tournamentName: data.tournament.name,
          isExisting: true,
          justCreated: true,
        });
      } else {
        setError(data.error || 'Could not create the tournament. Please try again.');
      }
    } catch (err) {
      setError('No connection. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  const canCreate = !!tournamentName.trim() && !isCreating;

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} eyebrow="NEW TOURNAMENT" title="Set it up" meta="You'll add courses and invite players next" />

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.inputLabel}>TOURNAMENT NAME</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Summer Golf Challenge 2026"
          placeholderTextColor={colors.placeholder}
          value={tournamentName}
          onChangeText={setTournamentName}
          maxLength={80}
          autoFocus
        />

        <FormatPicker value={format} onChange={setFormat} />
        <Text style={styles.hint}>You can change this later from the tournament page.</Text>

        {!!error && <Text style={[styles.errorText, { marginTop: 16 }]}>{error}</Text>}

        <Button label={isCreating ? 'Creating...' : 'Create tournament'} onPress={createTournament} disabled={!canCreate} style={{ marginTop: 22 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.ground,
  },
  body: {
    padding: 20,
    paddingTop: 28,
    paddingBottom: 40,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    letterSpacing: 2.5,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 16,
    minHeight: 56,
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    marginBottom: 20,
    backgroundColor: colors.surface,
    color: colors.ink,
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    marginTop: -8,
    marginBottom: 14,
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 8,
  },
});
