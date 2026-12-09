import notifee, {
  AndroidNotificationSetting,
  AuthorizationStatus,
  TriggerType,
} from '@notifee/react-native';
import { reminderTimestamp, syncReminderNotifications } from '../src/reminders';
import type { Memory } from '../src/memory';

jest.mock('react-native-url-polyfill', () => ({
  URL: jest.requireActual('node:url').URL,
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  createAsyncStorage: () => ({}),
}));
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    getNotificationSettings: jest.fn(),
    getTriggerNotifications: jest.fn(),
    createChannel: jest.fn(),
    createTriggerNotification: jest.fn(),
    cancelTriggerNotification: jest.fn(),
  },
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationSetting: { ENABLED: 1, DISABLED: 0 },
  AuthorizationStatus: { AUTHORIZED: 1, DENIED: 0 },
  TriggerType: { TIMESTAMP: 0 },
}));

const memory: Memory = {
  id: 'one',
  title: 'Invoice',
  kind: 'Note',
  body: '',
  collection: '',
  favorite: false,
  createdAt: 1,
  updatedAt: 1,
  reminder: '2099-06-20',
};

test('uses local midnight for an older date-only reminder', () => {
  expect(reminderTimestamp(memory)).toBe(new Date(2099, 5, 20).getTime());
  expect(reminderTimestamp({ ...memory, reminderTime: '13:46' })).toBe(
    new Date(2099, 5, 20, 13, 46).getTime(),
  );
  expect(reminderTimestamp({ ...memory, reminderTime: '26:00' })).toBeNaN();
});

test('schedules a future reminder and cancels it when removed', async () => {
  jest.mocked(notifee.getNotificationSettings).mockResolvedValue({
    authorizationStatus: AuthorizationStatus.AUTHORIZED,
    android: { alarm: AndroidNotificationSetting.DISABLED },
  } as Awaited<ReturnType<typeof notifee.getNotificationSettings>>);
  jest.mocked(notifee.getTriggerNotifications).mockResolvedValue([]);
  await syncReminderNotifications([memory]);
  const trigger = {
    type: TriggerType.TIMESTAMP as const,
    timestamp: reminderTimestamp(memory),
  };
  expect(notifee.createTriggerNotification).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'recallix-reminder-one',
      data: { memoryId: 'one' },
      android: expect.objectContaining({ smallIcon: 'recallix_notification' }),
    }),
    trigger,
  );
  jest
    .mocked(notifee.getTriggerNotifications)
    .mockResolvedValue([
      { notification: { id: 'recallix-reminder-one' }, trigger },
    ]);
  await syncReminderNotifications([]);
  expect(notifee.cancelTriggerNotification).toHaveBeenCalledWith(
    'recallix-reminder-one',
  );
});
