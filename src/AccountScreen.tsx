import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  authError,
  canUseDemoSignIn,
  needsVerification,
  requestReset,
  resendVerification,
  resetPassword,
  signIn,
  signUp,
  verifyEmail,
  type Session,
} from './auth';
import { brandBackground, RecallixMark } from './RecallixMark';
import { Action, Field, color } from './ui';

type Screen = 'signIn' | 'signUp' | 'verify' | 'forgot' | 'reset';
const headings: Record<Screen, [string, string, string]> = {
  signIn: ['Sign in', 'Open your Recallix library.', 'Sign in'],
  signUp: [
    'Create your account',
    'Set up your private memory library.',
    'Create account',
  ],
  verify: [
    'Verify your email',
    'Enter the verification code sent to your email.',
    'Verify email',
  ],
  forgot: [
    'Forgot password?',
    'Enter the email address for your Recallix account.',
    'Send reset code',
  ],
  reset: [
    'Reset your password',
    'Use the code from your email to choose a new password.',
    'Reset password',
  ],
};

export function AccountScreen({
  onSignedIn,
}: {
  onSignedIn: (session: Session) => void;
}) {
  const [screen, setScreen] = useState<Screen>('signIn');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const running = useRef(false);

  function navigate(next: Screen, message = '') {
    setScreen(next);
    setPassword('');
    setCode('');
    setError('');
    setNotice(message);
  }

  async function run(action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      setError(authError(reason));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function submit() {
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError('Enter a valid email address.');
      return;
    }
    if (screen === 'signUp' && !name.trim()) {
      setError('Enter your name.');
      return;
    }
    if ((screen === 'signUp' || screen === 'reset') && password.length < 8) {
      setError('Use at least eight characters.');
      return;
    }
    if (screen === 'signIn' && !password) {
      setError('Enter your password.');
      return;
    }
    if ((screen === 'verify' || screen === 'reset') && !code.trim()) {
      setError('Enter the code from your email.');
      return;
    }
    run(async () => {
      switch (screen) {
        case 'signIn':
          try {
            onSignedIn(await signIn(address, password));
          } catch (reason) {
            if (!needsVerification(reason)) throw reason;
            navigate('verify');
            await resendVerification(address);
          }
          break;
        case 'signUp': {
          const result = await signUp(name.trim(), address, password);
          navigate(result.UserConfirmed ? 'signIn' : 'verify');
          break;
        }
        case 'verify':
          await verifyEmail(address, code.trim());
          navigate('signIn', 'Email verified. Sign in to continue.');
          break;
        case 'forgot':
          await requestReset(address);
          navigate(
            'reset',
            'If an eligible account exists, a reset code has been sent.',
          );
          break;
        case 'reset':
          await resetPassword(address, code.trim(), password);
          navigate(
            'signIn',
            'Password updated. Sign in with your new password.',
          );
          break;
      }
    });
  }

  const passwordScreen =
    screen === 'signIn' || screen === 'signUp' || screen === 'reset';
  const codeScreen = screen === 'verify' || screen === 'reset';
  const [title, description, button] = headings[screen];
  return (
    <SafeAreaView style={style.safe}>
      <KeyboardAvoidingView
        style={style.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={style.content}
        >
          <View style={style.brand}>
            <RecallixMark />
          </View>
          <View style={style.intro}>
            <Text accessibilityRole="header" style={style.title}>
              {title}
            </Text>
            <Text style={style.body}>{description}</Text>
            {screen === 'signIn' && canUseDemoSignIn && (
              <Text style={style.body}>
                Test sign-in accepts any valid email and any nonempty password.
                Test memories last until you sign out or restart the app.
              </Text>
            )}
          </View>
          {screen === 'signUp' && (
            <Field
              label="Name"
              value={name}
              onChangeText={setName}
              autoComplete="name"
              maxLength={80}
              editable={!busy}
            />
          )}
          <Field
            label="Email address"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            maxLength={254}
            editable={!busy && !codeScreen}
          />
          {codeScreen && (
            <Field
              label="Verification code"
              value={code}
              onChangeText={setCode}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              maxLength={12}
              editable={!busy}
            />
          )}
          {passwordScreen && (
            <Field
              label={screen === 'reset' ? 'New password' : 'Password'}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete={
                screen === 'signIn' ? 'current-password' : 'new-password'
              }
              maxLength={256}
              editable={!busy}
            />
          )}
          {screen === 'signIn' && (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              accessibilityLabel="Forgot password?"
              onPress={() => navigate('forgot')}
              style={style.linkButton}
            >
              <Text style={style.link}>Forgot password?</Text>
            </Pressable>
          )}
          {!!notice && (
            <Text accessibilityLiveRegion="polite" style={style.body}>
              {notice}
            </Text>
          )}
          {!!error && (
            <Text accessibilityLiveRegion="polite" style={style.error}>
              {error}
            </Text>
          )}
          <Action
            label={busy ? 'Please wait…' : button}
            onPress={submit}
            disabled={busy}
          />
          {codeScreen && (
            <Action
              secondary
              label="Resend code"
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const address = email.trim().toLowerCase();
                  if (screen === 'verify') await resendVerification(address);
                  else await requestReset(address);
                  setNotice(
                    'If an eligible account exists, a new code has been sent.',
                  );
                })
              }
            />
          )}
          <Action
            secondary
            label={
              screen === 'signIn' ? 'Create an account' : 'Back to sign in'
            }
            onPress={() => navigate(screen === 'signIn' ? 'signUp' : 'signIn')}
            disabled={busy}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const style = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.bg },
  content: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    padding: 24,
    paddingTop: 42,
    gap: 16,
  },
  brand: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: brandBackground,
    alignItems: 'center',
    justifyContent: 'center',
  },
  intro: { gap: 6, paddingBottom: 10 },
  title: {
    color: color.ink,
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -1,
  },
  body: { color: color.muted, fontSize: 15, lineHeight: 22 },
  linkButton: {
    minHeight: 44,
    alignSelf: 'flex-end',
    justifyContent: 'center',
  },
  link: { color: color.green, fontSize: 14, fontWeight: '700' },
  error: { color: color.warning, fontSize: 14, lineHeight: 20 },
});
