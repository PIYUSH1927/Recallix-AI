import * as Keychain from 'react-native-keychain';
import config from '../aws-config.json';
import ReactNativeBlobUtil from 'react-native-blob-util';
import type { Asset, Memory } from './memory';

export type Account = { id: string; email: string; name: string };
const keychain = { service: 'com.recallix.cognito' };
type Tokens = { AccessToken: string; RefreshToken?: string; ExpiresIn: number };

class CognitoError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
  }
}

export function authError(error: unknown) {
  if (error instanceof CognitoError) {
    const messages: Record<string, string> = {
      NotAuthorizedException:
        'The email or password is incorrect, or your session has expired.',
      UserNotFoundException: 'The email or password is incorrect.',
      UsernameExistsException:
        'This email already has an account. Sign in or reset your password.',
      CodeMismatchException: 'That verification code is incorrect.',
      ExpiredCodeException: 'That code expired. Request a new code.',
      InvalidPasswordException:
        'Use at least eight characters with uppercase, lowercase, a number, and a symbol.',
      LimitExceededException: 'Too many attempts. Try again later.',
      TooManyRequestsException: 'Too many attempts. Try again later.',
    };
    return messages[error.code] || error.message;
  }
  return 'Could not connect to your account. Check your internet connection and try again.';
}

async function cognito<T>(action: string, body: object) {
  if (
    !/^[a-z]{2}(?:-[a-z0-9]+)+-\d+$/.test(config.region) ||
    !/^[a-z0-9]+$/i.test(config.userPoolClientId)
  ) {
    throw new CognitoError(
      'Configuration',
      'Account services have not been configured for this build.',
    );
  }
  const result = await fetch(
    'https://cognito-idp.' + config.region + '.amazonaws.com/',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.' + action,
      },
      body: JSON.stringify(body),
    },
  );
  const data = await result.json();
  if (!result.ok)
    throw new CognitoError(
      String(data.__type || '')
        .split('#')
        .pop() || 'RequestFailed',
      data.message || 'Could not complete the account request.',
    );
  return data as T;
}

export function needsVerification(error: unknown) {
  return (
    error instanceof CognitoError && error.code === 'UserNotConfirmedException'
  );
}

export async function signUp(name: string, email: string, password: string) {
  return cognito<{ UserConfirmed: boolean }>('SignUp', {
    ClientId: config.userPoolClientId,
    Username: email,
    Password: password,
    UserAttributes: [
      { Name: 'email', Value: email },
      { Name: 'name', Value: name },
    ],
  });
}

export async function verifyEmail(email: string, code: string) {
  await cognito('ConfirmSignUp', {
    ClientId: config.userPoolClientId,
    Username: email,
    ConfirmationCode: code,
  });
}

export async function resendVerification(email: string) {
  await cognito('ResendConfirmationCode', {
    ClientId: config.userPoolClientId,
    Username: email,
  });
}

export async function requestReset(email: string) {
  try {
    await cognito('ForgotPassword', {
      ClientId: config.userPoolClientId,
      Username: email,
    });
  } catch (error) {
    if (
      !(error instanceof CognitoError) ||
      error.code !== 'UserNotFoundException'
    )
      throw error;
  }
}

export async function resetPassword(
  email: string,
  code: string,
  password: string,
) {
  await cognito('ConfirmForgotPassword', {
    ClientId: config.userPoolClientId,
    Username: email,
    ConfirmationCode: code,
    Password: password,
  });
}

async function startSession(tokens: Tokens, refreshToken: string) {
  const result = await cognito<{
    UserAttributes: { Name: string; Value: string }[];
  }>('GetUser', { AccessToken: tokens.AccessToken });
  const attributes = Object.fromEntries(
    result.UserAttributes.map(({ Name, Value }) => [Name, Value]),
  );
  if (!attributes.sub || !attributes.email)
    throw new CognitoError(
      'Profile',
      'Your account is missing its identifier or verified email.',
    );
  const account: Account = {
    id: attributes.sub,
    email: attributes.email,
    name: attributes.name || attributes.email,
  };
  let access = tokens.AccessToken;
  let expiresAt = Date.now() + tokens.ExpiresIn * 1000;
  let refreshing: Promise<string> | undefined;
  let signedOut = false;
  return {
    account,
    async getAccessToken() {
      if (signedOut) throw new Error('Session ended');
      if (Date.now() + 60000 < expiresAt) return access;
      if (!refreshing)
        refreshing = refresh(refreshToken)
          .then(next => {
            if (signedOut) throw new Error('Session ended');
            access = next.AccessToken;
            expiresAt = Date.now() + next.ExpiresIn * 1000;
            return access;
          })
          .finally(() => {
            refreshing = undefined;
          });
      return refreshing;
    },
    async signOut() {
      await Keychain.resetGenericPassword(keychain);
      signedOut = true;
      cognito('RevokeToken', {
        ClientId: config.userPoolClientId,
        Token: refreshToken,
      }).catch(() => undefined);
    },
  };
}
export type Session = Awaited<ReturnType<typeof startSession>> & {
  demoMemories?: Map<string, Memory>;
};

export const canUseDemoSignIn =
  __DEV__ && !config.region && !config.userPoolClientId && !config.apiBaseUrl;

export async function discardDemoAttachment(asset?: Asset) {
  if (asset?.uri.startsWith('file://')) {
    await ReactNativeBlobUtil.fs
      .unlink(decodeURI(asset.uri.slice(7)))
      .catch(() => undefined);
  }
}

export async function changePassword(
  session: Session,
  current: string,
  replacement: string,
) {
  await cognito('ChangePassword', {
    AccessToken: await session.getAccessToken(),
    PreviousPassword: current,
    ProposedPassword: replacement,
  });
}

async function refresh(refreshToken: string) {
  const result = await cognito<{ AuthenticationResult: Tokens }>(
    'InitiateAuth',
    {
      ClientId: config.userPoolClientId,
      AuthFlow: 'REFRESH_TOKEN_AUTH',
      AuthParameters: { REFRESH_TOKEN: refreshToken },
    },
  );
  return result.AuthenticationResult;
}

export async function signIn(
  email: string,
  password: string,
): Promise<Session> {
  if (
    canUseDemoSignIn &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    !!password
  ) {
    const demoMemories = new Map<string, Memory>();
    return {
      account: { id: 'demo:' + email, name: email.split('@')[0], email },
      demoMemories,
      async getAccessToken() {
        throw new Error('Demo sign-in has no AWS session.');
      },
      async signOut() {
        await Promise.all(
          [...demoMemories.values()].map(memory =>
            discardDemoAttachment(memory.asset),
          ),
        );
        demoMemories.clear();
      },
    };
  }
  const result = await cognito<{ AuthenticationResult?: Tokens }>(
    'InitiateAuth',
    {
      ClientId: config.userPoolClientId,
      AuthFlow: 'USER_PASSWORD_AUTH',
      AuthParameters: { USERNAME: email, PASSWORD: password },
    },
  );
  const tokens = result.AuthenticationResult;
  if (!tokens?.RefreshToken)
    throw new CognitoError(
      'Challenge',
      'This account requires a sign-in challenge that this build does not support.',
    );
  const session = await startSession(tokens, tokens.RefreshToken);
  await Keychain.setGenericPassword('refresh', tokens.RefreshToken, keychain);
  return session;
}

export async function restoreSession() {
  const saved = await Keychain.getGenericPassword(keychain);
  if (!saved) return;
  try {
    return await startSession(await refresh(saved.password), saved.password);
  } catch (error) {
    if (
      error instanceof CognitoError &&
      error.code === 'NotAuthorizedException'
    ) {
      await Keychain.resetGenericPassword(keychain);
      return;
    }
    throw error;
  }
}
