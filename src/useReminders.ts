import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import notifee, { EventType } from '@notifee/react-native';
import {
  reminderKey,
  reminderPreferences,
  reminderTimestamp,
  requestReminderPermission,
  syncReminderNotifications,
} from './reminders';
import type { Memory } from './memory';

export function useReminders(
  memories: Memory[],
  ready: boolean,
  timelineVisible: boolean,
  accountId: string,
) {
  const seenKey = 'seen/' + accountId;
  const [now, setNow] = useState(Date.now);
  const [seen, setSeen] = useState<string[]>();
  const [opened, setOpened] = useState<string>();
  const [scheduleError, setScheduleError] = useState(false);
  useEffect(() => {
    reminderPreferences
      .getItem(seenKey)
      .then(raw => {
        const parsed = raw ? JSON.parse(raw) : [];
        setSeen(Array.isArray(parsed) ? parsed : []);
      })
      .catch(() => setSeen([]));
    function openMemory(id: unknown) {
      if (typeof id === 'string') setOpened(id);
    }
    const unsubscribe = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS)
        openMemory(detail.notification?.data?.memoryId);
      if (type === EventType.DELIVERED) setNow(Date.now());
    });
    if (Platform.OS === 'android') {
      notifee
        .getInitialNotification()
        .then(initial => openMemory(initial?.notification.data?.memoryId))
        .catch(() => undefined);
    }
    return unsubscribe;
  }, [seenKey]);
  useEffect(() => {
    if (!ready) return;
    let active = true;
    function sync() {
      setNow(Date.now());
      syncReminderNotifications(memories).then(
        () => {
          if (active) setScheduleError(false);
        },
        () => {
          if (active) setScheduleError(true);
        },
      );
    }
    requestReminderPermission(true)
      .catch(() => undefined)
      .then(() => {
        if (active) sync();
      });
    const timer = setInterval(() => setNow(Date.now()), 10000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') sync();
    });
    return () => {
      active = false;
      clearInterval(timer);
      listener.remove();
    };
  }, [memories, ready]);
  useEffect(() => {
    if (!ready || !seen) return;
    const current = memories.filter(memory =>
      Number.isFinite(reminderTimestamp(memory)),
    );
    const keys = new Set(current.map(reminderKey));
    const next = new Set(seen.filter(key => keys.has(key)));
    if (timelineVisible) {
      current
        .filter(memory => reminderTimestamp(memory) <= now)
        .forEach(memory => next.add(reminderKey(memory)));
    }
    if (next.size === seen.length && seen.every(key => next.has(key))) return;
    const saved = [...next];
    setSeen(saved);
    reminderPreferences
      .setItem(seenKey, JSON.stringify(saved))
      .catch(() => undefined);
  }, [memories, now, ready, seen, seenKey, timelineVisible]);
  const count =
    !ready || timelineVisible
      ? 0
      : memories.filter(
          memory =>
            reminderTimestamp(memory) <= now &&
            !seen?.includes(reminderKey(memory)),
        ).length;
  return { count, opened, setOpened, scheduleError };
}
