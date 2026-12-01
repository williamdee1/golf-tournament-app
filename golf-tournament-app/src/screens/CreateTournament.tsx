import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ScrollView } from 'react-native';
import { API_ENDPOINTS } from '../config/api';
import { AppNavigation, AppRoute } from '../navigation/types';

type Props = {
  navigation: AppNavigation;
  sessionToken?: string;
};

export default function CreateTournament({ navigation, sessionToken }: Props) {
  const [tournamentName, setTournamentName] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState('');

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
        body: JSON.stringify({ name, courses: [] }),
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
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>New Tournament</Text>
        <Text style={styles.headerSubtitle}>Give your tournament a name</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.inputLabel}>TOURNAMENT NAME</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g., Summer Golf Challenge 2026"
          placeholderTextColor="#888"
          value={tournamentName}
          onChangeText={setTournamentName}
          onSubmitEditing={createTournament}
          maxLength={80}
          autoFocus
        />

        {!!error && <Text style={styles.errorText}>{error}</Text>}

        <TouchableOpacity
          style={[styles.button, !canCreate && styles.disabledButton]}
          onPress={createTournament}
          disabled={!canCreate}
          activeOpacity={0.85}
        >
          <Text style={styles.buttonText}>{isCreating ? 'Creating...' : 'Create Tournament'}</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>Next you'll add courses and share the code with your group.</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f0f3f0',
  },
  header: {
    backgroundColor: '#062612',
    paddingHorizontal: 20,
    paddingTop: 52,
    paddingBottom: 28,
  },
  backButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: -10,
    marginBottom: 6,
  },
  backButtonText: {
    color: 'rgba(255,255,255,0.9)',
    fontSize: 15,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '300',
    color: '#ffffff',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.75)',
    letterSpacing: 0.3,
  },
  body: {
    padding: 20,
    paddingTop: 28,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1f7a47',
    letterSpacing: 2,
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 6,
    padding: 14,
    fontSize: 15,
    marginBottom: 20,
    backgroundColor: '#ffffff',
    color: '#1a1a1a',
    fontWeight: '300',
  },
  button: {
    backgroundColor: '#2d9e5f',
    padding: 15,
    borderRadius: 4,
    alignItems: 'center',
  },
  disabledButton: {
    backgroundColor: 'rgba(45,158,95,0.25)',
  },
  buttonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  errorText: {
    color: '#c62828',
    fontSize: 14,
    marginTop: -8,
    marginBottom: 14,
  },
  hint: {
    color: '#555',
    fontSize: 13,
    marginTop: 14,
    textAlign: 'center',
  },
});
