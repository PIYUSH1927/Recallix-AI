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
import { Action, Icon, color, styles as ui } from './ui';
import type { Account } from './auth';

export function Profile({
  account,
  demo,
  openSettings,
  onSignOut,
}: {
  account: Account;
  demo: boolean;
  openSettings: () => void;
  onSignOut: () => void;
}) {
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
          <Text style={ui.caption}>
            {demo
              ? 'Notifications and test workspace'
              : 'Notifications and cloud storage'}
          </Text>
        </View>
        <Icon name="chevron" tint={color.muted} size={18} />
      </Pressable>
      <Action label="Sign out" onPress={onSignOut} secondary />
    </View>
  );
}
export function ProfileSettings({
  memoryCount,
  demo,
}: {
  memoryCount: number;
  demo: boolean;
}) {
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
      <View style={style.account}>
        <Text accessibilityRole="header" style={style.heading}>
          {demo ? 'Test workspace' : 'Cloud storage'}
        </Text>
        <Text style={style.description}>
          {memoryCount} {memoryCount === 1 ? 'memory' : 'memories'}{' '}
          {demo ? 'in this test session.' : 'in your Recallix account.'}
        </Text>
      </View>
    </View>
  );
}

const style = StyleSheet.create({
  stack: { gap: 14 },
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
