import React, { useState, useEffect } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform, Image } from 'react-native';
import Text from '../components/Text';
import { Button, ErrorText, Field, FieldLabel, LinkButton } from '../components/ui';
import { colors, fonts, radius } from '../theme';
import { API_ENDPOINTS } from '../config/api';
import { api, NO_CONNECTION } from '../services/api';
import {
  SocialProvider,
  SocialProviders,
  renderGoogleButton,
  prepareApple,
  signInWithApple,
  APPLE_LOGO_URI,
} from '../services/socialAuth';

type Props = {
  onLogin: (user: any, token: string) => void;
  // Arrived from an invite link
  invited?: boolean;
};

export default function LoginScreen({ onLogin, invited }: Props) {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [handicapIndex, setHandicapIndex] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [providers, setProviders] = useState<SocialProviders | null>(null);
  const [googleWidth, setGoogleWidth] = useState(0);
  const [error, setError] = useState('');
  // Set after a first-time Google/Apple sign-in, while the user creates or links an account
  const [pendingSocial, setPendingSocial] = useState<{ provider: SocialProvider; idToken: string; suggestedUsername: string } | null>(null);
  // null until the user says whether they've played before
  const [accountMode, setAccountMode] = useState<'create' | 'link' | null>(null);

  // On web, sign-in is Google/Apple only (buttons for the providers configured on the backend).
  // Native apps keep username/password until native Google/Apple sign-in exists.
  const loadProviders = () => {
    setError('');
    fetch(API_ENDPOINTS.authProviders)
      .then(response => response.json())
      .then((data: SocialProviders) => {
        setProviders(data);
        if (data.apple) prepareApple(data.apple.clientId, data.apple.redirectURI).catch(() => {});
      })
      .catch(() => setError(NO_CONNECTION));
  };
  useEffect(() => {
    if (Platform.OS === 'web') loadProviders();
  }, []);

  // Google renders its own button into the container, so redo it whenever the container remounts
  useEffect(() => {
    if (!providers?.google || pendingSocial || googleWidth === 0) return;
    renderGoogleButton('google-signin-button', providers.google.clientId, googleWidth,
      idToken => submitSocial({ provider: 'google', idToken }))
      .catch(() => setError('Google sign-in is unavailable right now.'));
  }, [providers, pendingSocial, googleWidth]);

  const parsedIndex = () => {
    const value = parseFloat(handicapIndex.trim().replace(',', '.'));
    return Number.isNaN(value) ? null : value;
  };

  const submitPassword = async () => {
    setIsLoading(true);
    setError('');
    const result = await api(isLogin ? API_ENDPOINTS.login : API_ENDPOINTS.register, undefined, 'POST',
      { username: username.trim(), password, ...(isLogin ? {} : { handicapIndex: parsedIndex() }) });
    setIsLoading(false);
    if (result.ok) onLogin(result.data.user, result.data.sessionToken);
    else setError(result.error);
  };

  const submitSocial = async (body: { provider: SocialProvider; idToken: string; [key: string]: any }) => {
    setIsLoading(true);
    setError('');
    const result = await api(API_ENDPOINTS.socialLogin, undefined, 'POST', body);
    setIsLoading(false);
    if (result.ok) {
      onLogin(result.data.user, result.data.sessionToken);
    } else if (result.data.needsAccount) {
      setPendingSocial({ provider: body.provider, idToken: body.idToken, suggestedUsername: result.data.suggestedUsername });
      setAccountMode(null);
      setPassword('');
      setHandicapIndex('');
    } else {
      setError(result.error);
    }
  };

  const handleAppleSignIn = async () => {
    setError('');
    try {
      const result = await signInWithApple();
      if (result) submitSocial({ provider: 'apple', ...result });
    } catch (problem: any) {
      setError(problem.message);
    }
  };

  const completeSocialAccount = () => {
    if (!pendingSocial) return;
    submitSocial({
      provider: pendingSocial.provider,
      idToken: pendingSocial.idToken,
      action: accountMode,
      username: username.trim(),
      password,
      handicapIndex: parsedIndex(),
    });
  };

  const chooseAccountMode = (mode: 'create' | 'link' | null) => {
    setAccountMode(mode);
    setUsername(mode === 'create' ? pendingSocial?.suggestedUsername || '' : '');
    setPassword('');
    setError('');
  };

  const startAgain = () => {
    setPendingSocial(null);
    setUsername('');
    setPassword('');
    setHandicapIndex('');
    setError('');
  };

  const canSubmit = !!(username.trim() && password.trim() && !isLoading);
  const canCompleteSocial = !!(username.trim() && (accountMode === 'create' || password) && !isLoading);
  const providerName = pendingSocial?.provider === 'google' ? 'Google' : 'Apple';

  const nameField = (label: string) => (
    <>
      <FieldLabel>{label}</FieldLabel>
      <Field value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} maxLength={24} accessibilityLabel={label} />
    </>
  );
  const passwordField = (
    <>
      <FieldLabel>Password</FieldLabel>
      <Field value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" accessibilityLabel="Password" />
    </>
  );
  const handicapField = (
    <>
      <FieldLabel>Handicap index (optional)</FieldLabel>
      <Field value={handicapIndex} onChangeText={setHandicapIndex} keyboardType="decimal-pad" maxLength={5} accessibilityLabel="Handicap index" />
    </>
  );

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <Text style={styles.wordmark} accessibilityRole="header">Caddie</Text>
        <Text style={styles.tagline}>Scores and leaderboards for golf trips and tournaments</Text>

        <View style={styles.card}>
          {pendingSocial && !accountMode ? (
            <>
              <Text style={styles.title}>Have you played on Caddie before?</Text>
              <Text style={styles.text}>
                If you had a username and password, link that account to keep its tournaments and scores.
              </Text>
              <Button label="Link my old account" onPress={() => chooseAccountMode('link')} style={{ marginTop: 18 }} />
              <Button variant="secondary" label="I'm new to Caddie" onPress={() => chooseAccountMode('create')} style={{ marginTop: 10 }} />
              <LinkButton label="Cancel" onPress={startAgain} style={{ alignSelf: 'center', marginTop: 6 }} />
            </>
          ) : pendingSocial ? (
            <>
              <Text style={styles.title}>{accountMode === 'create' ? 'Create your account' : 'Link your old account'}</Text>
              <Text style={styles.text}>
                {accountMode === 'create'
                  ? 'Choose the name other players will see.'
                  : `Enter the username and password you used before. From now on ${providerName} signs you in to that account.`}
              </Text>
              {nameField(accountMode === 'create' ? 'Name' : 'Username')}
              {accountMode === 'link' ? passwordField : handicapField}
              <ErrorText>{error}</ErrorText>
              <Button
                label={isLoading ? 'Please wait...' : accountMode === 'create' ? 'Create account' : 'Link account'}
                onPress={completeSocialAccount}
                disabled={!canCompleteSocial}
                style={{ marginTop: 18 }}
              />
              <LinkButton label="Back" onPress={() => chooseAccountMode(null)} style={{ alignSelf: 'center', marginTop: 6 }} />
            </>
          ) : Platform.OS === 'web' ? (
            <>
              <Text style={styles.title}>Sign in</Text>
              {invited && <Text style={styles.text}>You'll then go straight to the tournament you were invited to.</Text>}
              <View style={{ height: 16 }} />
              {providers?.google && (
                <View
                  nativeID="google-signin-button"
                  style={styles.googleButton}
                  onLayout={e => setGoogleWidth(e.nativeEvent.layout.width)}
                />
              )}
              {providers?.apple && (
                <TouchableOpacity style={styles.appleButton} onPress={handleAppleSignIn} accessibilityRole="button" activeOpacity={0.85}>
                  <Image source={{ uri: APPLE_LOGO_URI }} style={styles.appleLogo} />
                  <Text style={styles.appleButtonText}>Continue with Apple</Text>
                </TouchableOpacity>
              )}
              {(isLoading || (!providers && !error)) && <Text style={styles.text}>{isLoading ? 'Signing in...' : 'Loading...'}</Text>}
              {providers && !providers.google && !providers.apple && <ErrorText>Sign-in is unavailable right now. Please try again later.</ErrorText>}
              <ErrorText>{error}</ErrorText>
              {!providers && !!error && <Button variant="secondary" label="Try again" onPress={loadProviders} style={{ marginTop: 12 }} />}
            </>
          ) : (
            <>
              <Text style={styles.title}>{isLogin ? 'Sign in' : 'Create your account'}</Text>
              {nameField('Username')}
              {passwordField}
              {!isLogin && handicapField}
              <ErrorText>{error}</ErrorText>
              <Button label={isLoading ? 'Please wait...' : isLogin ? 'Sign in' : 'Create account'} onPress={submitPassword} disabled={!canSubmit} style={{ marginTop: 18 }} />
              <LinkButton
                label={isLogin ? 'New here? Create an account' : 'Already have an account? Sign in'}
                onPress={() => { setIsLogin(!isLogin); startAgain(); }}
                style={{ alignSelf: 'center', marginTop: 6 }}
              />
            </>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.green,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    alignSelf: 'center',
    width: '100%',
    maxWidth: 440,
    paddingHorizontal: 20,
    paddingVertical: 40,
  },
  wordmark: {
    fontFamily: fonts.title,
    fontSize: 46,
    lineHeight: 58,
    color: colors.onGreen,
  },
  tagline: {
    fontSize: 16,
    lineHeight: 23,
    color: colors.onGreenMuted,
    marginTop: 4,
    marginBottom: 28,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: 20,
  },
  title: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: '700',
    color: colors.ink,
  },
  text: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    marginTop: 6,
  },
  googleButton: {
    minHeight: 44,
    marginBottom: 12,
  },
  appleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: '#000000',
  },
  appleLogo: {
    width: 17,
    height: 17,
    marginTop: -2,
  },
  appleButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
