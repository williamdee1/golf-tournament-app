import React, { useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import Text from '../components/Text';
import { ClubHeader, Button, ErrorText, Field, FieldLabel } from '../components/ui';
import { colors, fonts } from '../theme';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { AppNavigation } from '../navigation/types';
import FormatPicker from '../components/FormatPicker';
import { DEFAULT_FORMAT, TournamentFormat } from '../utils/scoring';

type Props = {
  navigation: AppNavigation;
  sessionToken?: string;
};

export default function CreateTournament({ navigation, sessionToken }: Props) {
  const [name, setName] = useState('');
  const [format, setFormat] = useState<TournamentFormat>(DEFAULT_FORMAT);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');

  // The tournament is saved straight away, so courses added next are saved as they're added
  const create = async () => {
    if (!name.trim() || isCreating) return;
    setIsCreating(true);
    setError('');
    const result = await api(API_ENDPOINTS.tournaments, sessionToken, 'POST', { name: name.trim(), courses: [], format });
    setIsCreating(false);
    if (!result.ok) return setError(result.error);
    // Replace this screen so Back from the new tournament goes home, not back to this form
    const { tournament } = result.data;
    navigation.replace('TournamentDetail', { tournamentId: tournament.id, tournamentName: tournament.name, justCreated: true });
  };

  return (
    <View style={styles.container}>
      <ClubHeader onBack={() => navigation.goBack()} eyebrow="New tournament" title="Set it up" meta="You'll add courses and invite players next" />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <FieldLabel>Tournament name</FieldLabel>
        <Field style={styles.name} placeholder="e.g., Summer Golf Challenge 2026" value={name} onChangeText={setName} maxLength={80} autoFocus accessibilityLabel="Tournament name" />
        <FormatPicker value={format} onChange={setFormat} />
        <Text style={styles.hint}>You can change this later from the tournament page.</Text>
        <ErrorText>{error}</ErrorText>
        <Button label={isCreating ? 'Creating...' : 'Create tournament'} onPress={create} disabled={!name.trim() || isCreating} style={{ marginTop: 22 }} />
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
    paddingTop: 10,
    paddingBottom: 40,
  },
  name: {
    minHeight: 56,
    paddingHorizontal: 16,
    fontFamily: fonts.display,
    fontSize: 24,
    fontWeight: '600',
    marginBottom: 20,
    backgroundColor: colors.surface,
  },
  hint: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 8,
  },
});
