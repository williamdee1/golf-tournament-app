import React, { useState } from 'react';
import { Button, Dialog, ErrorText, Field, FieldLabel } from './ui';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';

type Props = {
  user: any;
  sessionToken: string;
  onLinked: (user: any, sessionToken: string) => void;
  onClose: () => void;
};

// Moves this Google/Apple sign-in onto an old username/password account and switches to it
export default function LinkAccountDialog({ user, sessionToken, onLinked, onClose }: Props) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [error, setError] = useState('');
  const canLink = !!username.trim() && !!password && !isLinking;

  const link = async () => {
    if (!canLink) return;
    setIsLinking(true);
    setError('');
    const result = await api(API_ENDPOINTS.linkExistingAccount, sessionToken, 'POST', { username: username.trim(), password });
    setIsLinking(false);
    if (result.ok) onLinked(result.data.user, result.data.sessionToken);
    else setError(result.error);
  };

  return (
    <Dialog
      visible
      onClose={onClose}
      title="Link your old account"
      subtitle={`Enter the username and password you used before. This sign-in will open that account from now on. Any tournaments and scores on this new account (${user?.username}) move over to it, and this account is removed.`}
      actions={(
        <>
          <Button variant="secondary" label="Cancel" onPress={onClose} style={{ flex: 1 }} />
          <Button label={isLinking ? 'Linking...' : 'Link'} onPress={link} disabled={!canLink} style={{ flex: 1 }} />
        </>
      )}
    >
      <FieldLabel>Username</FieldLabel>
      <Field value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} accessibilityLabel="Username" />
      <FieldLabel>Password</FieldLabel>
      <Field value={password} onChangeText={setPassword} secureTextEntry onSubmitEditing={link} accessibilityLabel="Password" />
      <ErrorText>{error}</ErrorText>
    </Dialog>
  );
}
