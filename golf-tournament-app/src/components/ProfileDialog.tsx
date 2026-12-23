import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Text from './Text';
import { Button, Dialog, ErrorText, Field, FieldLabel, LinkButton } from './ui';
import { API_ENDPOINTS } from '../config/api';
import { api } from '../services/api';
import { useInstall } from '../services/webApp';
import { colors, fonts } from '../theme';

type Props = {
  user: any;
  sessionToken: string;
  onSaved: (user: any) => void;
  onStats: () => void;
  onLinkAccount: () => void;
  onLogout: () => void;
  onClose: () => void;
};

const indexText = (user: any) => (typeof user?.handicapIndex === 'number' ? String(user.handicapIndex) : '');

export default function ProfileDialog({ user, sessionToken, onSaved, onStats, onLinkAccount, onLogout, onClose }: Props) {
  const [name, setName] = useState<string>(user?.username || '');
  const [index, setIndex] = useState(indexText(user));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  // Whether this account signs in with Google/Apple (only then can an old account be linked to it)
  const [canLink, setCanLink] = useState(false);
  const { method, install } = useInstall();

  // The server's copy is the latest (e.g. changed on another device)
  useEffect(() => {
    api(API_ENDPOINTS.me, sessionToken).then(result => {
      if (!result.ok) return;
      const latest = result.data.user;
      // Don't overwrite anything typed meanwhile
      setName(current => (current === user?.username ? latest.username : current));
      setIndex(current => (current === indexText(user) ? indexText(latest) : current));
      setCanLink((latest.linkedProviders || []).length > 0);
    });
  }, []);

  const save = async () => {
    const value = index.trim().replace(',', '.');
    setIsSaving(true);
    setError('');
    const result = await api(API_ENDPOINTS.me, sessionToken, 'PUT', { username: name, handicapIndex: value === '' ? null : value });
    setIsSaving(false);
    if (result.ok) onSaved(result.data.user);
    else setError(result.error);
  };

  return (
    <Dialog
      visible
      onClose={onClose}
      title="Your profile"
      centered
      top={(
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{(name || '?').charAt(0).toUpperCase()}</Text>
        </View>
      )}
      actions={(
        <>
          <Button variant="secondary" label="Close" onPress={onClose} style={{ flex: 1 }} />
          <Button variant="danger" label="Sign out" onPress={onLogout} style={{ flex: 1 }} />
        </>
      )}
    >
      <FieldLabel>Display name</FieldLabel>
      <Field value={name} onChangeText={setName} maxLength={24} autoCorrect={false} accessibilityLabel="Display name" />
      <FieldLabel>Handicap index</FieldLabel>
      <Field value={index} onChangeText={setIndex} keyboardType="decimal-pad" maxLength={5} accessibilityLabel="Handicap index" />
      <Text style={styles.hint}>
        Your starting course handicap on a course you haven't set one for. You can change it on the scorecard.
      </Text>
      <ErrorText>{error}</ErrorText>
      <Button label={isSaving ? 'Saving...' : 'Save'} onPress={save} disabled={isSaving || !name.trim()} style={{ marginTop: 16 }} />

      <View style={styles.links}>
        <LinkButton label="Your stats" onPress={onStats} />
        {canLink && <LinkButton label="Link an old username and password account" onPress={onLinkAccount} />}
        {method === 'prompt' && <LinkButton label="Add Caddie to your home screen" onPress={install} />}
      </View>
      {method === 'ios' && (
        <Text style={styles.hint}>To keep Caddie on your home screen, tap the browser's Share button, then Add to Home Screen.</Text>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 10,
  },
  avatarText: {
    fontFamily: fonts.display,
    color: colors.cream,
    fontSize: 32,
    fontWeight: '600',
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 8,
  },
  links: {
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.hairline,
  },
});
