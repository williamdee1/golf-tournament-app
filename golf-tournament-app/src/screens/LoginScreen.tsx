import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Image,
} from 'react-native';
import { NavigationProp } from '@react-navigation/native';
import { API_ENDPOINTS } from '../config/api';
import {
  SocialProvider,
  SocialProviders,
  renderGoogleButton,
  prepareApple,
  signInWithApple,
  APPLE_LOGO_URI,
} from '../services/socialAuth';

type Props = {
  navigation: NavigationProp<any>;
  onLogin: (user: any, token: string) => void;
};

// ─── Clean input with animated bottom border ──────────────────────────────────
type InputProps = {
  placeholder: string;
  value: string;
  onChangeText: (t: string) => void;
  secureTextEntry?: boolean;
  keyboardType?: any;
};

function MinimalInput({ placeholder, value, onChangeText, secureTextEntry, keyboardType }: InputProps) {
  const [focused, setFocused] = useState(false);
  const borderAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(borderAnim, {
      toValue: focused ? 1 : 0,
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [focused]);

  const borderColor = borderAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['rgba(255,255,255,0.2)', '#2d9e5f'],
  });

  return (
    <View style={inputStyles.wrapper}>
      <Text style={inputStyles.label}>{placeholder}</Text>
      <Animated.View style={[inputStyles.inputBox, { borderColor }]}>
        <TextInput
          style={[
            inputStyles.input,
            Platform.OS === 'web' ? ({
              outlineStyle: 'none',
              // Override browser autofill blue — must be a solid colour, not transparent
              WebkitBoxShadow: '0 0 0 30px #1e3d28 inset',
              WebkitTextFillColor: '#ffffff',
              caretColor: '#ffffff',
            } as any) : {},
          ]}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize="none"
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor="rgba(255,255,255,0.35)"
          selectionColor="#2d9e5f"
        />
      </Animated.View>
    </View>
  );
}

const inputStyles = StyleSheet.create({
  wrapper: {
    marginBottom: 20,
    position: 'relative',
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 1.5,
    color: 'rgba(255,255,255,0.4)',
    marginBottom: 8,
    textTransform: 'uppercase' as any,
  },
  inputBox: {
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: '#1e3d28',
    paddingHorizontal: 14,
    paddingVertical: 2,
  },
  input: {
    fontSize: 15,
    fontWeight: '300',
    color: '#ffffff',
    backgroundColor: 'transparent',
    paddingVertical: 12,
  },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function LoginScreen({ navigation, onLogin }: Props) {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [handicapIndex, setHandicapIndex] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [providers, setProviders] = useState<SocialProviders | null>(null);
  const [googleWidth, setGoogleWidth] = useState(0);
  const [socialError, setSocialError] = useState('');
  // Set after a first-time Google/Apple sign-in, while the user creates or links an account
  const [pendingSocial, setPendingSocial] = useState<{ provider: SocialProvider; idToken: string; suggestedUsername: string } | null>(null);
  // null until the user says whether they've played before
  const [accountMode, setAccountMode] = useState<'create' | 'link' | null>(null);

  // On web, sign-in is Google/Apple only (buttons for the providers configured on the backend).
  // Native apps keep username/password until native Google/Apple sign-in exists.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    fetch(API_ENDPOINTS.authProviders)
      .then(response => response.json())
      .then((data: SocialProviders) => {
        setProviders(data);
        if (data.apple) prepareApple(data.apple.clientId, data.apple.redirectURI).catch(() => {});
      })
      .catch(() => setSocialError('Sign-in is unavailable right now. Please refresh to try again.'));
  }, []);

  // Google renders its own button into the container, so redo it whenever the container remounts
  useEffect(() => {
    if (!providers?.google || pendingSocial || googleWidth === 0) return;
    renderGoogleButton('google-signin-button', providers.google.clientId, googleWidth,
      idToken => submitSocial({ provider: 'google', idToken }))
      .catch(() => setSocialError('Google sign-in is unavailable right now'));
  }, [providers, pendingSocial, googleWidth]);

  // Staggered entry
  const titleAnim   = useRef(new Animated.Value(0)).current;
  const taglineAnim = useRef(new Animated.Value(0)).current;
  const cardAnim    = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.stagger(120, [
      Animated.timing(titleAnim,   { toValue: 1, duration: 500, useNativeDriver: true }),
      Animated.timing(taglineAnim, { toValue: 1, duration: 400, useNativeDriver: true }),
      Animated.timing(cardAnim,    { toValue: 1, duration: 400, useNativeDriver: true }),
    ]).start();
  }, []);

  const titleStyle   = { opacity: titleAnim,   transform: [{ translateY: titleAnim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] };
  const taglineStyle = { opacity: taglineAnim, transform: [{ translateY: taglineAnim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] };
  const cardStyle    = { opacity: cardAnim,    transform: [{ translateY: cardAnim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] };

  const handleSubmit = async () => {
    if (!username.trim() || !password.trim()) {
      Alert.alert('Error', 'Username and password are required');
      return;
    }
    setIsLoading(true);
    try {
      const endpoint = isLogin ? API_ENDPOINTS.login : API_ENDPOINTS.register;
      const body = isLogin
        ? { username: username.trim(), password }
        : { username: username.trim(), password, handicapIndex: handicapIndex ? parseFloat(handicapIndex) : null };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (data.success) {
        onLogin(data.user, data.sessionToken);
      } else {
        Alert.alert('Error', data.error || 'Authentication failed');
      }
    } catch (error) {
      Alert.alert('Error', `Failed to connect to server: ${error.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  const submitSocial = async (body: { provider: SocialProvider; idToken: string; [key: string]: any }) => {
    setIsLoading(true);
    setSocialError('');
    try {
      const response = await fetch(API_ENDPOINTS.socialLogin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (data.success) {
        onLogin(data.user, data.sessionToken);
      } else if (data.needsAccount) {
        setPendingSocial({ provider: body.provider, idToken: body.idToken, suggestedUsername: data.suggestedUsername });
        setAccountMode(null);
        setPassword('');
        setHandicapIndex('');
      } else {
        setSocialError(data.error || 'Sign-in failed');
      }
    } catch (error) {
      setSocialError('Failed to connect to server. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleAppleSignIn = async () => {
    setSocialError('');
    try {
      const result = await signInWithApple();
      if (result) submitSocial({ provider: 'apple', ...result });
    } catch (error: any) {
      setSocialError(error.message);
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
      handicapIndex: handicapIndex ? parseFloat(handicapIndex) : null,
    });
  };

  const chooseAccountMode = (mode: 'create' | 'link' | null) => {
    setAccountMode(mode);
    setUsername(mode === 'create' ? pendingSocial?.suggestedUsername || '' : '');
    setPassword('');
    setSocialError('');
  };

  const cancelSocial = () => {
    setPendingSocial(null);
    setUsername('');
    setPassword('');
    setHandicapIndex('');
    setSocialError('');
  };

  const toggleMode = () => {
    setIsLogin(!isLogin);
    setUsername('');
    setPassword('');
    setHandicapIndex('');
    setSocialError('');
  };

  const canSubmit = !!(username.trim() && password.trim() && !isLoading);
  const canCompleteSocial = !!(username.trim() && (accountMode === 'create' || password) && !isLoading);
  const providerName = pendingSocial?.provider === 'google' ? 'Google' : 'Apple';

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <Animated.Text style={[styles.heroTitle, titleStyle]}>
            Caddie
          </Animated.Text>
          <Animated.Text style={[styles.tagline, taglineStyle]}>
            ELEVATE YOUR SCORECARD
          </Animated.Text>
        </View>

        {/* Login card */}
        <Animated.View
          style={[
            styles.card,
            cardStyle,
            (Platform.OS === 'web' ? {
              backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
            } : {}) as any,
          ]}
        >
          {pendingSocial && !accountMode ? (
            <>
              <Text style={styles.socialStepTitle}>{providerName} account verified</Text>
              <Text style={styles.socialStepText}>
                Have you played on Caddie before with a username and password?
              </Text>

              <TouchableOpacity style={[styles.button, { marginBottom: 12 }]} onPress={() => chooseAccountMode('link')} activeOpacity={0.85}>
                <Text style={styles.buttonText}>Yes, link my old account</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.secondaryButton} onPress={() => chooseAccountMode('create')} activeOpacity={0.85}>
                <Text style={styles.secondaryButtonText}>No, I'm new to Caddie</Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toggleButton} onPress={cancelSocial}>
                <Text style={styles.toggleText}>Cancel</Text>
              </TouchableOpacity>
            </>
          ) : pendingSocial ? (
            <>
              <Text style={styles.socialStepTitle}>
                {accountMode === 'create' ? 'Create your account' : 'Link your old account'}
              </Text>
              <Text style={styles.socialStepText}>
                {accountMode === 'create'
                  ? 'Choose a username for your new Caddie account.'
                  : `Enter the username and password you used before. Your tournaments and scores stay with it, and from now on ${providerName} signs you in.`}
              </Text>

              <MinimalInput
                placeholder="Username"
                value={username}
                onChangeText={setUsername}
              />

              {accountMode === 'link' ? (
                <MinimalInput
                  placeholder="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />
              ) : (
                <MinimalInput
                  placeholder="Handicap Index (optional)"
                  value={handicapIndex}
                  onChangeText={setHandicapIndex}
                  keyboardType="numeric"
                />
              )}

              {!!socialError && <Text style={styles.errorText}>{socialError}</Text>}

              <TouchableOpacity
                style={[styles.button, !canCompleteSocial && styles.buttonDisabled]}
                onPress={completeSocialAccount}
                disabled={!canCompleteSocial}
                activeOpacity={0.85}
              >
                <Text style={styles.buttonText}>
                  {isLoading ? 'Elevating your game...' : (accountMode === 'create' ? 'Create Account' : 'Link Account')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity style={styles.toggleButton} onPress={() => chooseAccountMode(null)}>
                <Text style={styles.toggleText}>← Back</Text>
              </TouchableOpacity>
            </>
          ) : Platform.OS === 'web' ? (
            <>
              <Text style={styles.socialStepText}>Sign in with your Google or Apple account</Text>

              {providers?.google && (
                <View
                  nativeID="google-signin-button"
                  style={styles.googleButton}
                  onLayout={e => setGoogleWidth(e.nativeEvent.layout.width)}
                />
              )}

              {providers?.apple && (
                <TouchableOpacity style={styles.appleButton} onPress={handleAppleSignIn} activeOpacity={0.85}>
                  <Image source={{ uri: APPLE_LOGO_URI }} style={styles.appleLogo} />
                  <Text style={styles.appleButtonText}>Continue with Apple</Text>
                </TouchableOpacity>
              )}

              {!providers && !socialError && <Text style={[styles.toggleText, { textAlign: 'center' }]}>Loading...</Text>}
              {providers && !providers.google && !providers.apple && (
                <Text style={styles.errorText}>Sign-in is unavailable right now. Please try again later.</Text>
              )}
              {!!socialError && <Text style={[styles.errorText, { marginTop: 14, marginBottom: 0 }]}>{socialError}</Text>}
            </>
          ) : (
          <>
          <MinimalInput
            placeholder="Username"
            value={username}
            onChangeText={setUsername}
          />

          <MinimalInput
            placeholder="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
          />

          {!isLogin && (
            <MinimalInput
              placeholder="Handicap Index (optional)"
              value={handicapIndex}
              onChangeText={setHandicapIndex}
              keyboardType="numeric"
            />
          )}

          <TouchableOpacity
            style={[styles.button, !canSubmit && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={!canSubmit}
            activeOpacity={0.85}
          >
            <Text style={styles.buttonText}>
              {isLoading ? 'Elevating your game...' : (isLogin ? 'Sign In' : 'Create Account')}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.toggleButton} onPress={toggleMode}>
            <Text style={styles.toggleText}>
              {isLogin ? "Don't have an account? Sign up" : 'Already have an account? Sign in'}
            </Text>
          </TouchableOpacity>
          </>
          )}
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    // Linear gradient via backgroundImage on web; solid fallback on native
    backgroundColor: '#062612',
    ...(Platform.OS === 'web' ? {
      backgroundImage: 'linear-gradient(180deg, #062612 0%, #113d23 100%)' as any,
    } : {}),
  },

  scroll: {
    flexGrow: 1,
    paddingHorizontal: 28,
    paddingTop: 110,
    paddingBottom: 60,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center' as any,
  },

  // ── Hero ──
  hero: {
    alignItems: 'center',
    marginBottom: 52,
  },
  heroTitle: {
    fontSize: 52,
    fontWeight: '400',
    color: '#ffffff',
    letterSpacing: -0.5,
    textAlign: 'center',
    marginBottom: 14,
  },
  tagline: {
    fontSize: 10,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.32)',
    letterSpacing: 5,
    textAlign: 'center',
  },

  // ── Card ──
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: 36,
  },

  // ── Button ──
  button: {
    backgroundColor: '#2d9e5f',
    paddingVertical: 15,
    borderRadius: 4,
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 24,
    transitionProperty: 'background-color, box-shadow' as any,
    transitionDuration: '200ms' as any,
  },
  buttonDisabled: {
    backgroundColor: 'rgba(45,158,95,0.25)',
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 1,
  },

  // ── Toggle ──
  toggleButton: {
    alignItems: 'center',
  },
  toggleText: {
    color: 'rgba(255,255,255,0.3)',
    fontSize: 13,
    fontWeight: '400',
  },

  secondaryButton: {
    paddingVertical: 15,
    borderRadius: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    marginBottom: 24,
  },
  secondaryButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.5,
  },

  // ── Social sign-in ──
  googleButton: {
    minHeight: 40,
    alignItems: 'center',
    marginBottom: 12,
  },
  appleButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#000000',
    height: 40,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  appleLogo: {
    width: 16,
    height: 16,
    marginRight: 8,
  },
  appleButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '500',
  },
  errorText: {
    color: '#ff8a80',
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 16,
  },
  socialStepTitle: {
    color: '#ffffff',
    fontSize: 18,
    fontWeight: '400',
    textAlign: 'center',
    marginBottom: 8,
  },
  socialStepText: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginBottom: 28,
  },
});
