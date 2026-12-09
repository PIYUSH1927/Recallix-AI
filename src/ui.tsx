import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { dateLabel, type Kind, type Memory } from './memory';

export const color = {
  bg: '#F6F7F4',
  paper: '#FFFFFF',
  ink: '#192620',
  muted: '#54635B',
  line: '#DBE2DA',
  green: '#215B46',
  soft: '#E4EFE6',
  dark: '#193E32',
  white: '#FFFFFF',
  warning: '#9C392F',
};
const paths = {
  profile:
    'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  settings: 'M4 7h16M4 17h16M8 4v6m8 4v6',
  home: 'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  library: 'M4 6h16v14H4zM3 3h18v3H3zM9 11h6',
  spark: 'M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7z',
  timeline: 'M12 7v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0z',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14m-6-6 6 6-6 6',
  chevron: 'm9 6 6 6-6 6',
  search: 'M20 20l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  close: 'm6 6 12 12M18 6 6 18',
  back: 'M19 12H5m6 6-6-6 6-6',
  photo: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M16 8h.01',
  file: 'M6 3h8l4 4v14H6zM14 3v5h4M9 13h6m-6 4h6',
  voice:
    'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6',
  link: 'M10 13l4-4m-7 6-1 1a3.5 3.5 0 0 0 5 5l4-4a3.5 3.5 0 0 0 0-5M9 12a3.5 3.5 0 0 1 0-5l4-4a3.5 3.5 0 0 1 5 5l-1 1',
  note: 'M4 4h16v11l-5 5H4zM15 20v-5h5M8 9h8m-8 4h4',
  receipt: 'M6 3l3 2 3-2 3 2 3-2v18l-3-2-3 2-3-2-3 2zM9 9h6m-6 5h6',
  star: 'm12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  bell: 'M6 9a6 6 0 0 1 12 0c0 7 2 7 2 8H4c0-1 2-1 2-8m4 11a2 2 0 0 0 4 0',
};
export type IconName = keyof typeof paths;
export function Icon({
  name,
  size = 22,
  tint = color.ink,
}: {
  name: IconName;
  size?: number;
  tint?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={paths[name]}
        stroke={tint}
        strokeWidth={1.65}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export const kindIcon: Record<Kind, IconName> = {
  Note: 'note',
  Photo: 'photo',
  File: 'file',
  Voice: 'voice',
  Link: 'link',
  Receipt: 'receipt',
};
export const kindTint: Record<Kind, string> = {
  Note: '#E8EBE3',
  Photo: '#E5EDDE',
  File: '#E9E9F2',
  Voice: '#F0E7EE',
  Link: '#E3EEE9',
  Receipt: '#F2E9DC',
};

export function GlyphButton({
  name,
  label,
  onPress,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.glyph, pressed && styles.pressed]}
    >
      <Icon name={name} />
    </Pressable>
  );
}

export function Action({
  label,
  onPress,
  secondary,
  disabled,
}: {
  label: string;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        secondary && styles.secondary,
        (pressed || disabled) && styles.pressed,
      ]}
    >
      <Text style={[styles.actionText, secondary && styles.secondaryText]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        style={[styles.input, props.multiline && styles.multiline]}
      />
    </View>
  );
}

export function MemoryRow({
  memory,
  onPress,
  last,
}: {
  memory: Memory;
  onPress: () => void;
  last?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.memory,
        !last && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.tile, { backgroundColor: kindTint[memory.kind] }]}>
        <Icon name={kindIcon[memory.kind]} size={20} />
      </View>
      <View style={styles.memoryCopy}>
        <Text style={styles.memoryTitle} numberOfLines={1}>
          {memory.title}
        </Text>
        <Text style={styles.caption} numberOfLines={1}>
          {memory.kind}
          {memory.collection ? ' · ' + memory.collection : ''}
        </Text>
      </View>
      <View style={styles.rowEnd}>
        {memory.favorite && <Icon name="star" size={15} tint={color.green} />}
        <Text style={styles.caption}>{dateLabel(memory.createdAt)}</Text>
      </View>
    </Pressable>
  );
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.empty}>
      <View style={styles.tile}>
        <Icon name="library" tint={color.green} />
      </View>
      <Text style={styles.memoryTitle}>{title}</Text>
      <Text style={[styles.caption, styles.center]}>{body}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  pressed: { opacity: 0.64 },
  glyph: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.paper,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    minHeight: 48,
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderRadius: 13,
    backgroundColor: color.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: {
    color: color.white,
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  secondary: {
    backgroundColor: color.paper,
    borderWidth: 1,
    borderColor: color.line,
  },
  secondaryText: { color: color.ink },
  chip: {
    borderRadius: 24,
    borderWidth: 1,
    borderColor: color.line,
    paddingHorizontal: 14,
    minHeight: 38,
    justifyContent: 'center',
    backgroundColor: color.paper,
  },
  chipSelected: { backgroundColor: color.dark, borderColor: color.dark },
  chipText: { color: color.ink, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: color.white },
  field: { gap: 7 },
  label: { fontSize: 14, fontWeight: '700', color: color.ink },
  input: {
    color: color.ink,
    backgroundColor: color.paper,
    borderColor: color.line,
    borderWidth: 1,
    borderRadius: 13,
    minHeight: 48,
    fontSize: 16,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  multiline: { minHeight: 115, textAlignVertical: 'top' },
  memory: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 13,
    gap: 11,
    minHeight: 68,
  },
  divider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: color.line,
  },
  tile: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: color.soft,
  },
  memoryCopy: { flex: 1, gap: 3 },
  memoryTitle: { color: color.ink, fontSize: 15, fontWeight: '700' },
  rowEnd: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  caption: { color: color.muted, fontSize: 12, lineHeight: 17 },
  empty: { alignItems: 'center', padding: 25, gap: 9 },
  center: { textAlign: 'center' },
});
