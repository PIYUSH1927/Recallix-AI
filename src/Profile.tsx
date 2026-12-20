import React, { useEffect, useState } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import notifee, { AuthorizationStatus } from '@notifee/react-native';
import { Action, Field, Icon, color, styles as ui } from './ui';
import { authError, changePassword, type Session } from './auth';
import type { Memory } from './memory';

export function Profile({
  session,
  openSettings,
  memories,
  onRefresh,
  onSignOut,
}: {
  session: Session;
  openSettings: () => void;
  memories: Memory[];
  onRefresh: () => void;
  onSignOut: () => void;
}) {
  const { account } = session;
  const [changing, setChanging] = useState(false);
  return (
    <View style={style.stack}>
      <View style={style.account}>
        <View style={style.avatar}>
          <Icon name="profile" size={24} tint={color.green} />
        </View>
        <Text accessibilityRole="header" style={style.heading}>
          {account.name}
        </Text>
        <Text style={style.description}>{account.email}</Text>
      </View>
      <View style={style.account}>
        <Text accessibilityRole="header" style={style.heading}>
          Library
        </Text>
        <View style={style.metrics}>
          <LibraryMetric label="Memories" value={memories.length} />
          <LibraryMetric
            label="Attachments"
            value={memories.filter(item => !!item.asset).length}
          />
          <LibraryMetric
            label="Reminders"
            value={memories.filter(item => !!item.reminder).length}
          />
        </View>
        {!session.demoMemories && (
          <Action label="Refresh from cloud" onPress={onRefresh} secondary />
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={openSettings}
        style={style.settingsRow}
      >
        <View style={ui.tile}>
          <Icon name="settings" tint={color.green} size={20} />
        </View>
        <View style={ui.memoryCopy}>
          <Text style={ui.memoryTitle}>Settings</Text>
          <Text style={ui.caption}>Notifications</Text>
        </View>
        <Icon name="chevron" tint={color.muted} size={18} />
      </Pressable>
      <View style={style.account}>
        <Text accessibilityRole="header" style={style.heading}>
          Account security
        </Text>
        {session.demoMemories ? null : changing ? (
          <PasswordForm session={session} onClose={() => setChanging(false)} />
        ) : (
          <Action
            label="Change password"
            onPress={() => setChanging(true)}
            secondary
          />
        )}
        <Action label="Sign out" onPress={onSignOut} secondary />
      </View>
    </View>
  );
}
export function ProfileSettings() {
  const [permission, setPermission] = useState<boolean>();
  useEffect(() => {
    let active = true;
    function refresh() {
      notifee
        .getNotificationSettings()
        .then(settings => {
          if (active)
            setPermission(
              settings.authorizationStatus >= AuthorizationStatus.AUTHORIZED,
            );
        })
        .catch(() => {
          if (active) setPermission(undefined);
        });
    }
    refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  return (
    <View style={style.stack}>
      <View style={style.account}>
        <Text accessibilityRole="header" style={style.heading}>
          Notifications
        </Text>
        <Text style={style.description}>
          {permission === undefined
            ? 'Manage reminder alerts in your phone settings.'
            : permission
            ? 'Phone notification permission is on.'
            : 'Phone notification permission is off.'}
        </Text>
        <Action
          label="Open notification settings"
          secondary
          onPress={() => {
            notifee
              .openNotificationSettings()
              .catch(() => Alert.alert('Could not open notification settings'));
          }}
        />
      </View>
    </View>
  );
}

function LibraryMetric({ label, value }: { label: string; value: number }) {
  return (
    <View style={style.metric}>
      <Text style={ui.memoryTitle}>{value}</Text>
      <Text style={ui.caption}>{label}</Text>
    </View>
  );
}

function PasswordForm({
  session,
  onClose,
}: {
  session: Session;
  onClose: () => void;
}) {
  const [current, setCurrent] = useState('');
  const [replacement, setReplacement] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (busy) return;
    if (!current || replacement.length < 8 || replacement !== confirmation) {
      setError(
        'Enter your current password and matching new passwords of at least eight characters.',
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      await changePassword(session, current, replacement);
      onClose();
      Alert.alert('Password updated');
    } catch (reason) {
      setError(authError(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={style.stack}>
      <Field
        label="Current password"
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        editable={!busy}
        autoComplete="current-password"
        maxLength={256}
      />
      <Field
        label="New password"
        value={replacement}
        onChangeText={setReplacement}
        secureTextEntry
        editable={!busy}
        autoComplete="new-password"
        maxLength={256}
      />
      <Field
        label="Confirm new password"
        value={confirmation}
        onChangeText={setConfirmation}
        secureTextEntry
        editable={!busy}
        maxLength={256}
      />
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={style.description}>
          {error}
        </Text>
      )}
      <Action
        label={busy ? 'Updating…' : 'Update password'}
        onPress={submit}
        disabled={busy}
      />
      <Action label="Cancel" onPress={onClose} disabled={busy} secondary />
    </View>
  );
}

const style = StyleSheet.create({
  stack: { gap: 14 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: {
    flexGrow: 1,
    flexBasis: 75,
    padding: 10,
    borderRadius: 10,
    backgroundColor: color.soft,
    gap: 3,
  },
  account: {
    gap: 12,
    padding: 18,
    backgroundColor: color.paper,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 18,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: color.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: {
    color: color.ink,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.45,
  },
  description: { color: color.muted, fontSize: 15, lineHeight: 22 },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: color.paper,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
  },
});
