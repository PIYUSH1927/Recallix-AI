import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';
import { AccountScreen } from '../src/AccountScreen';
import { signIn } from '../src/auth';
import { cloudLibrary } from '../src/cloudLibrary';

jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({ getAllKeys: () => new Promise(() => {}) }),
}));
jest.mock('@react-native-documents/picker', () => ({}));
jest.mock('../src/reminders', () => ({
  requestReminderPermission: async () => undefined,
}));
jest.mock('@notifee/react-native', () => ({}));
jest.mock('react-native-keychain', () => ({
  getGenericPassword: () => new Promise(() => {}),
}));
jest.mock('../src/useReminders', () => ({
  useReminders: () => ({ count: 0 }),
}));
jest.mock('react-native-image-picker', () => ({}));
jest.mock('react-native-nitro-sound', () => ({}));
jest.mock('react-native-blob-util', () => ({}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
}));
jest.mock('react-native-url-polyfill', () => ({
  URL: jest.requireActual('node:url').URL,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider',
  SafeAreaView: 'SafeAreaView',
}));

test('mounts while the secure session loads', () => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  const testGlobal = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  const previous = testGlobal.IS_REACT_ACT_ENVIRONMENT;
  testGlobal.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(<App />);
    });
    expect(
      renderer!.root.findAllByProps({ accessibilityLabel: 'Loading account' }),
    ).not.toHaveLength(0);
    ReactTestRenderer.act(() => renderer!.unmount());
  } finally {
    testGlobal.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});

test('keeps password recovery on the sign-in screen and opens a reset form', () => {
  let renderer: ReactTestRenderer.ReactTestRenderer;
  const testGlobal = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  const previous = testGlobal.IS_REACT_ACT_ENVIRONMENT;
  testGlobal.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    ReactTestRenderer.act(() => {
      renderer = ReactTestRenderer.create(
        <AccountScreen onSignedIn={jest.fn()} />,
      );
    });
    const root = renderer!.root;
    const forgot = root
      .findAllByProps({ accessibilityLabel: 'Forgot password?' })
      .find(node => typeof node.props.onPress === 'function');
    expect(forgot).toBeDefined();
    ReactTestRenderer.act(() => forgot!.props.onPress());
    expect(root.findAllByProps({ label: 'Send reset code' })).not.toHaveLength(
      0,
    );
    expect(
      root.findAllByProps({ accessibilityLabel: 'Password' }),
    ).toHaveLength(0);
    ReactTestRenderer.act(() =>
      root.findAllByProps({ label: 'Back to sign in' })[0].props.onPress(),
    );
    ReactTestRenderer.act(() =>
      root.findAllByProps({ label: 'Create an account' })[0].props.onPress(),
    );
    expect(root.findAllByProps({ label: 'Create account' })).not.toHaveLength(
      0,
    );
    expect(root.findAllByProps({ children: 'Forgot password?' })).toHaveLength(
      0,
    );
    ReactTestRenderer.act(() => renderer!.unmount());
  } finally {
    testGlobal.IS_REACT_ACT_ENVIRONMENT = previous;
  }
});

test('opens a temporary library with any valid email and nonempty password in the unconfigured debug build', async () => {
  const first = await signIn('first@example.com', 'x');
  const second = await signIn('second@example.com', 'y');
  const library = cloudLibrary(first);
  await library.save({
    id: 'note',
    kind: 'Note',
    title: 'Test note',
    body: 'Demo',
    collection: '',
    favorite: false,
    createdAt: 1,
    updatedAt: 1,
  });
  expect((await library.load()).map(memory => memory.title)).toEqual([
    'Test note',
  ]);
  expect(await cloudLibrary(second).load()).toEqual([]);
  await expect(first.getAccessToken()).rejects.toThrow('no AWS session');
  await first.signOut();
  expect(await library.load()).toEqual([]);
});
