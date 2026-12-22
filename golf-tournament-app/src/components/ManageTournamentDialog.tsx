import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { Button, Dialog, ErrorText, Field, FieldLabel, LinkButton } from './ui';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { setTournament } from '../services/tournamentStore';
import { confirmAction } from '../utils/notify';
import { colors } from '../theme';

type Props = { tournament: any; sessionToken: string; onDeleted: () => void; onClose: () => void };

// The creator's settings: name, who's in it, and deleting it
export default function ManageTournamentDialog({ tournament, sessionToken, onDeleted, onClose }: Props) {
  const [name, setName] = useState<string>(tournament.name);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  const rename = async () => {
    setIsSaving(true);
    setError('');
    const result = await api(API_ENDPOINTS.tournamentName(tournament.id), sessionToken, 'PUT', { name });
    setIsSaving(false);
    if (!result.ok) return setError(result.error);
    setTournament(result.data.tournament);
    onClose();
  };

  const removePlayer = (player: any) => confirmAction({
    title: `Remove ${player.username}?`,
    message: 'They come off the standings and scorecards. Their scores are kept, and come back if they join again.',
    confirmLabel: 'Remove',
    destructive: true,
    onConfirm: async () => {
      setError('');
      const result = await api(API_ENDPOINTS.tournamentPlayer(tournament.id, player.id), sessionToken, 'DELETE');
      if (result.ok) setTournament(result.data.tournament);
      else setError(result.error);
    },
  });

  const deleteTournament = () => confirmAction({
    title: `Delete ${tournament.name}?`,
    message: 'It disappears for everyone in it. You can restore it from your home screen for 30 days.',
    confirmLabel: 'Delete',
    destructive: true,
    onConfirm: async () => {
      setError('');
      const result = await api(API_ENDPOINTS.tournamentDetail(tournament.id), sessionToken, 'DELETE');
      if (result.ok) onDeleted();
      else setError(result.error);
    },
  });

  const canSave = !!name.trim() && name.trim() !== tournament.name && !isSaving;

  return (
    <Dialog
      visible
      onClose={onClose}
      title="Manage tournament"
      actions={(
        <>
          <Button variant="secondary" label="Close" onPress={onClose} style={{ flex: 1 }} />
          <Button label={isSaving ? 'Saving...' : 'Save name'} onPress={rename} disabled={!canSave} style={{ flex: 1 }} />
        </>
      )}
    >
      <FieldLabel>Name</FieldLabel>
      <Field value={name} onChangeText={setName} onSubmitEditing={() => canSave && rename()} maxLength={80} accessibilityLabel="Tournament name" />

      <FieldLabel>Players</FieldLabel>
      {tournament.players.map((player: any) => (
        <View key={player.id} style={styles.player}>
          <Text style={styles.playerName}>{player.username}</Text>
          {player.id === tournament.createdBy ? <Text style={styles.organiser}>Organiser</Text> : <LinkButton label="Remove" danger onPress={() => removePlayer(player)} />}
        </View>
      ))}
      <ErrorText>{error}</ErrorText>
      <Button variant="danger" label="Delete tournament" onPress={deleteTournament} style={{ marginTop: 22 }} />
    </Dialog>
  );
}

const styles = StyleSheet.create({
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 46,
    borderBottomWidth: 1,
    borderBottomColor: colors.hairline,
  },
  playerName: {
    flex: 1,
    fontSize: 15,
    color: colors.ink,
  },
  organiser: {
    fontSize: 14,
    color: colors.muted,
  },
});
