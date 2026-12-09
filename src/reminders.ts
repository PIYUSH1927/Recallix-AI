import { Alert, Platform } from 'react-native';
import { createAsyncStorage } from '@react-native-async-storage/async-storage';
import notifee, {
  AndroidImportance,
  AndroidNotificationSetting,
  AuthorizationStatus,
  TriggerType,
} from '@notifee/react-native';
import { defaultReminderTime, validDate, type Memory } from './memory';

export const reminderPreferences = createAsyncStorage('recallix-reminders');
const channelId = 'memory-reminders';
const notificationIcon = 'recallix_notification';
const prefix = 'recallix-reminder-';
let permissionRequest: Promise<void> | undefined;
let scheduleQueue = Promise.resolve();

export function reminderTimestamp(memory: Memory) {
  const { reminder, reminderTime = defaultReminderTime } = memory;
  return reminder &&
    validDate(reminder) &&
    /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)
    ? new Date(reminder + 'T' + reminderTime + ':00').getTime()
    : NaN;
}

export function reminderKey(memory: Memory) {
  return (
    memory.id +
    ':' +
    memory.reminder +
    ':' +
    (memory.reminderTime || defaultReminderTime)
  );
}

function permitted(status: AuthorizationStatus) {
  return status >= AuthorizationStatus.AUTHORIZED;
}

export function requestReminderPermission(firstLaunch = false) {
  if (permissionRequest) return permissionRequest;
  permissionRequest = (async () => {
    if (firstLaunch) {
      if (await reminderPreferences.getItem('permission-prompted')) return;
      await reminderPreferences.setItem('permission-prompted', 'yes');
    }
    const before = await notifee.getNotificationSettings();
    if (permitted(before.authorizationStatus)) return;
    const after = await notifee.requestPermission();
    if (!firstLaunch && !permitted(after.authorizationStatus)) {
      Alert.alert(
        'Enable reminder notifications?',
        'You can allow phone alerts in Settings. Reminders still appear in Recallix.',
        [
          { text: 'Not now', style: 'cancel' },
          {
            text: 'Open settings',
            onPress: () => {
              notifee.openNotificationSettings().catch(() => undefined);
            },
          },
        ],
      );
    }
  })().finally(() => {
    permissionRequest = undefined;
  });
  return permissionRequest;
}

export function syncReminderNotifications(memories: Memory[]) {
  const work = scheduleQueue.then(async () => {
    const settings = await notifee.getNotificationSettings();
    const enabled = permitted(settings.authorizationStatus);
    const now = Date.now();
    // Leave a slot under the platform limits for any already-delivering notification.
    const future = enabled
      ? memories
          .map(memory => ({ memory, timestamp: reminderTimestamp(memory) }))
          .filter(item => item.timestamp > now)
          .sort((a, b) => a.timestamp - b.timestamp)
          .slice(0, Platform.OS === 'android' ? 49 : 63)
      : [];
    const scheduled = await notifee.getTriggerNotifications();
    const wanted = new Set(future.map(({ memory }) => prefix + memory.id));
    for (const { notification } of scheduled) {
      if (notification.id?.startsWith(prefix) && !wanted.has(notification.id)) {
        await notifee.cancelTriggerNotification(notification.id);
      }
    }
    if (!future.length) return;
    if (Platform.OS === 'android') {
      await notifee.createChannel({
        id: channelId,
        name: 'Memory reminders',
        importance: AndroidImportance.HIGH,
      });
    }
    const exact =
      Platform.OS === 'android' &&
      settings.android.alarm === AndroidNotificationSetting.ENABLED;
    for (const { memory, timestamp } of future) {
      const id = prefix + memory.id;
      const old = scheduled.find(item => item.notification.id === id);
      if (
        old?.trigger.type === TriggerType.TIMESTAMP &&
        old.trigger.timestamp === timestamp &&
        old.notification.body === memory.title &&
        !!old.trigger.alarmManager === exact &&
        (Platform.OS !== 'android' ||
          old.notification.android?.smallIcon === notificationIcon)
      )
        continue;
      await notifee.createTriggerNotification(
        {
          id,
          title: 'Recallix reminder',
          body: memory.title,
          data: { memoryId: memory.id },
          android: {
            channelId,
            smallIcon: notificationIcon,
            pressAction: { id: 'open-memory' },
          },
        },
        {
          type: TriggerType.TIMESTAMP,
          timestamp,
          ...(exact ? { alarmManager: { allowWhileIdle: true } } : {}),
        },
      );
    }
  });
  scheduleQueue = work.catch(() => undefined);
  return work;
}

export async function clearAccountNotifications() {
  await syncReminderNotifications([]);
  const displayed = await notifee.getDisplayedNotifications();
  for (const { id } of displayed) {
    if (id?.startsWith(prefix)) await notifee.cancelDisplayedNotification(id);
  }
}
