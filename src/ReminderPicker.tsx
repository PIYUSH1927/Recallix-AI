import React, { useState } from 'react';
import {
  Keyboard,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { validDate } from './memory';
import { GlyphButton, Icon, color, styles as ui } from './ui';

function dateValue(date: Date) {
  return [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function monthStart(date: Date, offset = 0) {
  const first = new Date(date);
  first.setHours(12, 0, 0, 0);
  first.setDate(1);
  first.setMonth(first.getMonth() + offset);
  return first;
}

export function ReminderPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [month, setMonth] = useState(() => monthStart(new Date()));
  const selected = validDate(value) ? new Date(value + 'T12:00:00') : undefined;
  const today = dateValue(new Date());
  const monthLabel = month.toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const fullDate = (date: Date) =>
    date.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  const firstColumn = (month.getDay() + 6) % 7;
  const last = monthStart(month, 1);
  last.setDate(0);
  const weekCount = Math.ceil((firstColumn + last.getDate()) / 7);

  function open() {
    Keyboard.dismiss();
    setMonth(monthStart(selected || new Date()));
    setVisible(true);
  }

  function choose(date: string) {
    onChange(date);
    setVisible(false);
  }

  return (
    <View style={style.field}>
      <Text style={ui.label}>
        Reminder date{' '}
        <Text style={style.placeholder}>
          (Add a date only if you want a reminder)
        </Text>
      </Text>
      <View style={style.fieldRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            selected
              ? 'Reminder date, ' + fullDate(selected)
              : 'Choose reminder date'
          }
          onPress={open}
          style={style.trigger}
        >
          <Icon name="timeline" size={19} tint={color.green} />
          <Text style={[style.triggerText, !selected && style.placeholder]}>
            {selected ? fullDate(selected) : 'Choose a date'}
          </Text>
          <Icon name="chevron" size={17} tint={color.muted} />
        </Pressable>
        {!!selected && (
          <GlyphButton
            name="close"
            label="Clear reminder date"
            onPress={() => choose('')}
          />
        )}
      </View>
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
          <View accessibilityViewIsModal style={style.card}>
            <ScrollView
              bounces={false}
              contentContainerStyle={style.cardContent}
            >
              <View style={style.heading}>
                <Text accessibilityRole="header" style={ui.memoryTitle}>
                  Choose reminder date
                </Text>
                <GlyphButton
                  name="close"
                  label="Close calendar"
                  onPress={() => setVisible(false)}
                />
              </View>
              <View style={style.heading}>
                <GlyphButton
                  name="back"
                  label="Previous month"
                  onPress={() => setMonth(current => monthStart(current, -1))}
                />
                <Text
                  accessibilityLiveRegion="polite"
                  style={[ui.label, style.month]}
                >
                  {monthLabel}
                </Text>
                <GlyphButton
                  name="arrow"
                  label="Next month"
                  onPress={() => setMonth(current => monthStart(current, 1))}
                />
              </View>
              <View style={style.week}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, index) => (
                  <Text
                    key={index}
                    accessible={false}
                    style={[style.cell, style.weekday]}
                  >
                    {label}
                  </Text>
                ))}
              </View>
              {Array.from({ length: weekCount }, (_, week) => (
                <View key={week} style={style.week}>
                  {Array.from({ length: 7 }, (_cell, column) => {
                    const day = week * 7 + column - firstColumn + 1;
                    if (day < 1 || day > last.getDate())
                      return <View key={column} style={style.cell} />;
                    const date = new Date(month);
                    date.setDate(day);
                    const iso = dateValue(date);
                    const active = iso === value;
                    return (
                      <Pressable
                        key={column}
                        accessibilityRole="button"
                        accessibilityLabel={fullDate(date)}
                        accessibilityState={{ selected: active }}
                        onPress={() => choose(iso)}
                        style={style.cell}
                      >
                        <View
                          style={[
                            style.day,
                            iso === today && style.today,
                            active && style.selected,
                          ]}
                        >
                          <Text
                            style={[
                              style.dayText,
                              active && style.selectedText,
                            ]}
                          >
                            {day}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
              <Pressable
                accessibilityRole="button"
                onPress={() => choose(today)}
                style={style.todayAction}
              >
                <Text style={style.todayText}>Today</Text>
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const style = StyleSheet.create({
  field: { gap: 7 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  trigger: {
    flex: 1,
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
  triggerText: { flex: 1, color: color.ink, fontSize: 16 },
  placeholder: { color: color.muted },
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
    maxHeight: '100%',
    backgroundColor: color.paper,
    borderRadius: 21,
  },
  cardContent: { padding: 14, gap: 6 },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  month: { flex: 1, textAlign: 'center' },
  week: { flexDirection: 'row' },
  cell: {
    flex: 1,
    minHeight: 42,
    justifyContent: 'center',
    alignItems: 'center',
  },
  weekday: {
    minHeight: 24,
    textAlign: 'center',
    textAlignVertical: 'center',
    color: color.muted,
    fontSize: 12,
  },
  day: {
    width: '90%',
    maxWidth: 40,
    minHeight: 36,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayText: { color: color.ink, fontSize: 15, fontWeight: '600' },
  today: { borderWidth: 1, borderColor: color.green },
  selected: { backgroundColor: color.green },
  selectedText: { color: color.white },
  todayAction: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  todayText: { color: color.green, fontWeight: '700' },
});
