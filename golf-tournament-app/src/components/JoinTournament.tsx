import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { Button, ClubHeader, ErrorBox, ErrorText } from './ui';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { plural } from '../utils/courses';
import { colors, fonts, radius } from '../theme';

type Props = { tournamentId: string; sessionToken: string; onJoined: () => void; onHome: () => void };

// What someone sees when they open an invite link to a tournament they're not in yet
export default function JoinTournament({ tournamentId, sessionToken, onJoined, onHome }: Props) {
  const [info, setInfo] = useState<any>(null);
  const [loadError, setLoadError] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoadError('');
    const result = await api(API_ENDPOINTS.tournamentInfo(tournamentId), sessionToken);
    if (result.ok) setInfo(result.data.tournament);
    else setLoadError(result.error);
  };
  useEffect(() => { load(); }, [tournamentId]);

  const join = async () => {
    setIsJoining(true);
    setError('');
    const result = await api(API_ENDPOINTS.joinTournament(tournamentId), sessionToken, 'POST');
    // 409: already in it, e.g. added from another device meanwhile
    if (result.ok || result.status === 409) onJoined();
    else setError(result.error);
    setIsJoining(false);
  };

  const isFinished = info?.status === 'completed';

  return (
    <View style={{ flex: 1 }}>
      <ClubHeader onBack={onHome} eyebrow="Invitation" title={info?.name || 'Tournament'} meta={info ? `Organised by ${info.createdBy}` : undefined} />
      <View style={{ padding: 16 }}>
        {!!loadError && <ErrorBox message={loadError} onRetry={load} />}
        {info && (
          <View style={styles.card}>
            <Text style={styles.title}>{isFinished ? 'This tournament has finished' : "You're invited to play"}</Text>
            <Text style={styles.text}>
              {isFinished
                ? "New players can't join it any more. If you played in it, sign in with the account you used then."
                : `${plural(info.playersCount, 'player')} so far, ${info.coursesCount > 0 ? `over ${plural(info.coursesCount, 'course')}` : 'courses still to be added'}.`}
            </Text>
            <ErrorText>{error}</ErrorText>
            {isFinished
              ? <Button variant="secondary" label="Go to my tournaments" onPress={onHome} style={{ marginTop: 16 }} />
              : <Button label={isJoining ? 'Joining...' : 'Join tournament'} onPress={join} disabled={isJoining} style={{ marginTop: 16 }} />}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 20,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 30,
    fontWeight: '600',
    color: colors.ink,
  },
  text: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: 6,
  },
});
