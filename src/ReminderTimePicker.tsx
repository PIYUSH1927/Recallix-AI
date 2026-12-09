import React, { useState } from 'react';
import {
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Action, Icon, color, styles as ui } from './ui';

const rowHeight = 44;
const hours = Array.from({ length: 24 }, (_, number) =>
  String(number).padStart(2, '0'),
);
const minutes = Array.from({ length: 60 }, (_, number) =>
  String(number).padStart(2, '0'),
);

function TimeColumn({
  label,
  values,
  selected,
  onChange,
}: {
  label: string;
  values: string[];
  selected: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={style.column}>
      <Text style={ui.label}>{label}</Text>
      <FlatList
        data={values}
        keyExtractor={item => item}
        initialScrollIndex={Math.max(0, values.indexOf(selected))}
        getItemLayout={(_, index) => ({
          length: rowHeight,
          offset: rowHeight * index,
          index,
        })}
        style={style.list}
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label + ' ' + item}
            accessibilityState={{ selected: item === selected }}
            onPress={() => onChange(item)}
            style={[style.row, item === selected && style.selected]}
          >
            <Text style={ui.label}>{item}</Text>
          </Pressable>
        )}
        extraData={selected}
      />
    </View>
  );
}

export function ReminderTimePicker({
  value,
  enabled,
  onChange,
}: {
  value: string;
  enabled: boolean;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [hour, setHour] = useState('00');
  const [minute, setMinute] = useState('00');

  function open() {
    Keyboard.dismiss();
    const [currentHour, currentMinute] = value.split(':');
    setHour(currentHour);
    setMinute(currentMinute);
    setVisible(true);
  }

  return (
    <View style={style.field}>
      <Text style={ui.label}>Reminder time</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={'Reminder time, ' + value}
        accessibilityHint={enabled ? undefined : 'Choose a reminder date first'}
        accessibilityState={{ disabled: !enabled }}
        disabled={!enabled}
        onPress={open}
        style={[style.trigger, !enabled && ui.pressed]}
      >
        <Icon name="timeline" size={19} tint={color.green} />
        <Text style={style.value}>{value}</Text>
        <Icon name="chevron" size={17} tint={color.muted} />
      </Pressable>
      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={() => setVisible(false)}
      >
        <View style={style.backdrop}>
          <Pressable
            accessible={false}
            style={StyleSheet.absoluteFill}
            onPress={() => setVisible(false)}
          />
          {visible && (
            <View accessibilityViewIsModal style={style.card}>
              <Text accessibilityRole="header" style={ui.memoryTitle}>
                Choose reminder time
              </Text>
              <View style={style.columns}>
                <TimeColumn
                  label="Hour"
                  values={hours}
                  selected={hour}
                  onChange={setHour}
                />
                <TimeColumn
                  label="Minute"
                  values={minutes}
                  selected={minute}
                  onChange={setMinute}
                />
              </View>
              <View style={style.columns}>
                <View style={style.column}>
                  <Action
                    secondary
                    label="Cancel"
                    onPress={() => setVisible(false)}
                  />
                </View>
                <View style={style.column}>
                  <Action
                    label="Set time"
                    onPress={() => {
                      onChange(hour + ':' + minute);
                      setVisible(false);
                    }}
                  />
                </View>
              </View>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const style = StyleSheet.create({
  field: { gap: 7 },
  trigger: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.paper,
  },
  value: { flex: 1, fontSize: 16, color: color.ink },
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#19262088',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: color.paper,
    borderRadius: 21,
    padding: 16,
    gap: 14,
  },
  columns: { flexDirection: 'row', gap: 12 },
  column: { flex: 1, gap: 6 },
  list: {
    height: rowHeight * 4,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 12,
  },
  row: { height: rowHeight, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: color.soft },
});
