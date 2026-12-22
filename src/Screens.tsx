import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  dateLabel,
  defaultReminderTime,
  kinds,
  retrieve,
  type Kind,
  type Memory,
} from './memory';
import type { CloudAnswer, CloudLibrary } from './cloudLibrary';
import { answerTurn } from './conversation';
import { excerpt } from './memory';
import {
  Chip,
  Empty,
  Field,
  Icon,
  MemoryRow,
  color,
  kindIcon,
  kindTint,
  styles as ui,
} from './ui';

type Shared = { memories: Memory[]; open: (memory: Memory) => void };
const quickKinds: Kind[] = ['Photo', 'File', 'Voice', 'Link'];

export function MemoryList({ memories, open }: Shared) {
  return (
    <View style={style.panel}>
      {memories.map((memory, index) => (
        <MemoryRow
          key={memory.id}
          memory={memory}
          onPress={() => open(memory)}
          last={index === memories.length - 1}
        />
      ))}
    </View>
  );
}

export function Home({
  memories,
  open,
  add,
  ask,
  browse,
}: Shared & {
  add: (kind: Kind) => void;
  ask: () => void;
  browse: () => void;
}) {
  const week = new Date();
  week.setHours(0, 0, 0, 0);
  week.setDate(week.getDate() - ((week.getDay() + 6) % 7));
  const stats = [
    { name: 'Memories', count: memories.length },
    {
      name: 'Collections',
      count: new Set(
        memories.map(item => item.collection.toLowerCase()).filter(Boolean),
      ).size,
    },
    {
      name: 'This week',
      count: memories.filter(item => item.createdAt >= +week).length,
    },
  ];
  return (
    <View style={style.stack}>
      <View style={style.hero}>
        <View pointerEvents="none" style={style.ringOuter} />
        <View pointerEvents="none" style={style.ringInner} />
        <View style={style.heroIcon}>
          <Icon name="spark" tint="#D9EBDC" size={20} />
        </View>
        <Text style={style.heroTitle}>Your life,{'\n'}remembered.</Text>
        <Pressable
          onPress={ask}
          accessibilityRole="button"
          style={style.askBar}
        >
          <Icon name="search" size={19} tint={color.green} />
          <Text style={style.askText}>Ask about your memories</Text>
          <Icon name="arrow" size={18} tint={color.green} />
        </Pressable>
      </View>
      <View style={style.section}>
        <View style={style.sectionHead}>
          <Text accessibilityRole="header" style={style.heading}>
            Quick capture
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => add('Note')}
            hitSlop={8}
          >
            <Text style={style.link}>New note</Text>
          </Pressable>
        </View>
        <View style={style.quick}>
          {quickKinds.map(kind => (
            <Pressable
              accessibilityRole="button"
              key={kind}
              onPress={() => add(kind)}
              style={style.quickItem}
            >
              <View style={[ui.tile, { backgroundColor: kindTint[kind] }]}>
                <Icon name={kindIcon[kind]} size={20} />
              </View>
              <Text style={style.quickLabel}>{kind}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={[style.panel, style.stats]}>
        {stats.map((stat, index) => (
          <View
            key={stat.name}
            style={[style.stat, index !== 0 && style.statDivider]}
          >
            <Text style={style.statValue}>{stat.count}</Text>
            <Text style={ui.caption}>{stat.name}</Text>
          </View>
        ))}
      </View>
      <View style={style.section}>
        <View style={style.sectionHead}>
          <Text accessibilityRole="header" style={style.heading}>
            Recent memories
          </Text>
          <Pressable accessibilityRole="button" onPress={browse} hitSlop={8}>
            <Text style={style.link}>View all</Text>
          </Pressable>
        </View>
        {memories.length ? (
          <MemoryList memories={memories.slice(0, 5)} open={open} />
        ) : (
          <View style={style.panel}>
            <Empty
              title="Start with one memory"
              body="Save a note, photo, or link you want to find again."
            />
          </View>
        )}
      </View>
    </View>
  );
}

export function Library({ memories, open }: Shared) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Kind | 'All'>('All');
  const [collection, setCollection] = useState('');
  const names = [
    ...new Set(memories.map(item => item.collection).filter(Boolean)),
  ].sort();
  const visible = useMemo(() => {
    const selected = memories.filter(
      item =>
        (filter === 'All' || item.kind === filter) &&
        (!collection || item.collection === collection),
    );
    return query.trim() ? retrieve(selected, query) : selected;
  }, [memories, query, filter, collection]);
  return (
    <View style={style.stack}>
      <Field
        label="Search memories"
        value={query}
        onChangeText={setQuery}
        maxLength={240}
        placeholder="Search your library"
      />
      <View style={style.section}>
        <Text style={ui.label}>Type</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={style.chips}
        >
          {(['All', ...kinds] as const).map(item => (
            <Chip
              key={item}
              label={item}
              selected={filter === item}
              onPress={() => setFilter(item)}
            />
          ))}
        </ScrollView>
      </View>
      {!!names.length && (
        <View style={style.section}>
          <Text style={ui.label}>Collection</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={style.chips}
          >
            <Chip
              label="All collections"
              selected={!collection}
              onPress={() => setCollection('')}
            />
            {names.map(item => (
              <Chip
                key={item}
                label={item}
                selected={collection === item}
                onPress={() => setCollection(item)}
              />
            ))}
          </ScrollView>
        </View>
      )}
      <Text style={ui.caption}>
        {visible.length} {visible.length === 1 ? 'memory' : 'memories'}
      </Text>
      {visible.length ? (
        <MemoryList memories={visible} open={open} />
      ) : (
        <View style={style.panel}>
          <Empty
            title="No memories found"
            body="Save a new memory or adjust your filters."
          />
        </View>
      )}
    </View>
  );
}

function SourceImage({
  id,
  title,
  attachmentUrl,
}: {
  id: string;
  title: string;
  attachmentUrl: CloudLibrary['attachmentUrl'];
}) {
  const [uri, setUri] = useState('');
  useEffect(() => {
    let active = true;
    attachmentUrl(id)
      .then(url => {
        if (active) setUri(url);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [id, attachmentUrl]);
  return uri ? (
    <Image
      accessibilityLabel={title}
      source={{ uri }}
      resizeMode="contain"
      style={style.sourceImage}
    />
  ) : null;
}

export function Ask({
  memories,
  ask,
  attachmentUrl,
  openSource,
}: {
  memories: Memory[];
  ask: CloudLibrary['ask'];
  attachmentUrl: CloudLibrary['attachmentUrl'];
  openSource: (id: string) => void;
}) {
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<
    { question: string; topic?: string; cloud?: CloudAnswer; error?: string }[]
  >([]);
  const [pending, setPending] = useState(false);
  const sending = useRef(false);
  const messages = useRef<React.ComponentRef<typeof ScrollView>>(null);

  async function send() {
    const text = question.trim();
    if (!text || sending.current) return;
    setQuestion('');
    if (!ask) {
      const local = answerTurn(
        memories,
        turns.map(turn => ({
          question: turn.question,
          topic: turn.topic || turn.question,
          ids: turn.cloud?.sources.map(source => source.id) || [],
        })),
        text,
      );
      const sources = local.ids.flatMap((id, index) => {
        const memory = memories.find(item => item.id === id);
        return memory
          ? [
              {
                number: index + 1,
                id,
                title: memory.title,
                excerpt: excerpt(memory, text),
                image: !!memory.asset?.mime?.startsWith('image/'),
              },
            ]
          : [];
      });
      setTurns(current => [
        ...current,
        {
          question: text,
          topic: local.topic,
          cloud: {
            answer: sources.length
              ? 'Matching memories'
              : 'No matching memories found.',
            sources,
          },
        },
      ]);
      return;
    }
    const turnIndex = turns.length;
    sending.current = true;
    setPending(true);
    setTurns(current => [...current, { question: text }]);
    try {
      const cloud = await ask(
        text,
        turns
          .filter(turn => turn.cloud)
          .slice(-4)
          .map(turn => ({
            question: turn.question,
            answer: turn.cloud?.answer.slice(0, 3000),
            sourceIds: turn.cloud?.sources.slice(0, 6).map(source => source.id),
          })),
      );
      setTurns(current =>
        current.map((turn, index) =>
          index === turnIndex ? { ...turn, cloud } : turn,
        ),
      );
    } catch (reason) {
      const error =
        reason instanceof Error
          ? reason.message
          : 'Could not get an answer. Try again.';
      setTurns(current =>
        current.map((turn, index) =>
          index === turnIndex ? { ...turn, error } : turn,
        ),
      );
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <View style={style.chat}>
      {!!turns.length && (
        <View style={style.chatToolbar}>
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            disabled={pending}
            onPress={() => {
              setTurns([]);
              setQuestion('');
            }}
          >
            <Text style={style.link}>New chat</Text>
          </Pressable>
        </View>
      )}
      <ScrollView
        ref={messages}
        style={style.chatMessages}
        contentContainerStyle={style.chatContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (turns.length) messages.current?.scrollToEnd({ animated: true });
        }}
      >
        {!turns.length && (
          <View style={style.askIntro}>
            <Icon name="spark" tint={color.green} />
            <Text style={style.heading}>Ask about your memories</Text>
            <Text style={style.paragraph}>
              Find something you saved, then ask a follow-up about the sources.
            </Text>
          </View>
        )}
        {turns.map((turn, index) => {
          return (
            <View key={index} style={style.section}>
              <View style={style.questionBubble}>
                <Text selectable style={style.questionText}>
                  {turn.question}
                </Text>
              </View>
              <View style={style.reply}>
                {turn.cloud?.sources.map(source => (
                  <View key={source.number} style={style.result}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={'Open memory ' + source.title}
                      onPress={() => openSource(source.id)}
                      style={style.source}
                    >
                      <Text style={style.sourceTitle}>
                        {source.title} [{source.number}]
                      </Text>
                      <Icon name="chevron" size={16} tint={color.green} />
                    </Pressable>
                    {!!source.image && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={'Open image ' + source.title}
                        onPress={() => openSource(source.id)}
                      >
                        <SourceImage
                          id={source.id}
                          title={source.title}
                          attachmentUrl={attachmentUrl}
                        />
                      </Pressable>
                    )}
                    {!!source.excerpt && (
                      <Text selectable style={style.paragraph}>
                        {source.excerpt}
                      </Text>
                    )}
                  </View>
                ))}
                {!!turn.cloud && (
                  <View style={style.reply}>
                    <Text style={ui.label}>Recallix</Text>
                    <Text selectable style={style.answerText}>
                      {turn.cloud.answer}
                    </Text>
                  </View>
                )}
                {!turn.cloud && (
                  <Text
                    accessibilityLiveRegion="polite"
                    style={style.paragraph}
                  >
                    {turn.error || 'Searching your memories…'}
                  </Text>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
      <View style={style.composer}>
        <TextInput
          accessibilityLabel="Your question"
          placeholder="Ask a question…"
          placeholderTextColor={color.muted}
          value={question}
          onChangeText={setQuestion}
          onSubmitEditing={send}
          returnKeyType="send"
          maxLength={500}
          style={style.chatInput}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ disabled: pending || !question.trim() }}
          disabled={pending || !question.trim()}
          onPress={send}
          style={[style.send, (pending || !question.trim()) && ui.pressed]}
        >
          <Icon name="arrow" tint={color.white} size={20} />
        </Pressable>
      </View>
    </View>
  );
}

export function Timeline({
  memories,
  open,
  scheduleError,
}: Shared & { scheduleError?: boolean }) {
  const groups = new Map<string, Memory[]>();
  for (const item of memories) {
    const date = dateLabel(item.createdAt, true);
    groups.set(date, [...(groups.get(date) || []), item]);
  }
  const reminders = memories
    .filter(item => item.reminder)
    .sort(
      (a, b) =>
        (a.reminder || '').localeCompare(b.reminder || '') ||
        (a.reminderTime || defaultReminderTime).localeCompare(
          b.reminderTime || defaultReminderTime,
        ),
    );
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const thisMonth = memories.filter(item => item.createdAt >= monthStart);
  const counts = new Map<string, number>();
  for (const item of thisMonth) {
    const collection = item.collection || 'Uncategorized';
    counts.set(collection, (counts.get(collection) || 0) + 1);
  }
  const month = [...counts].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  return (
    <View style={style.stack}>
      <View style={style.section}>
        <View style={style.sectionHead}>
          <Text style={style.heading}>Reminders</Text>
          <Icon name="bell" tint={color.green} size={19} />
        </View>
        {scheduleError && (
          <Text style={style.paragraph}>
            Some phone alerts could not be scheduled. Your reminders are still
            listed here.
          </Text>
        )}
        {reminders.length ? (
          <View style={style.panel}>
            {reminders.map(item => (
              <Pressable
                accessibilityRole="button"
                onPress={() => open(item)}
                key={item.id}
                style={[ui.memory, ui.divider]}
              >
                <View style={ui.memoryCopy}>
                  <Text style={ui.memoryTitle}>{item.title}</Text>
                  <Text style={ui.caption}>
                    {item.reminder} · {item.reminderTime || defaultReminderTime}
                  </Text>
                </View>
                <Text
                  style={[ui.caption, item.reminder! < today && style.overdue]}
                >
                  {item.reminder! < today
                    ? 'Overdue'
                    : item.reminder === today
                    ? 'Today'
                    : 'Upcoming'}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={style.paragraph}>
            Add a reminder date to any memory to see it here.
          </Text>
        )}
      </View>
      {month.length > 0 && (
        <View style={style.section}>
          <View style={style.sectionHead}>
            <Text accessibilityRole="header" style={style.heading}>
              This month
            </Text>
            <Text style={ui.caption}>
              {thisMonth.length}{' '}
              {thisMonth.length === 1 ? 'memory' : 'memories'}
            </Text>
          </View>
          <View style={style.panel}>
            {month.map(([collection, count], index) => (
              <View
                key={collection}
                style={[ui.memory, index < month.length - 1 && ui.divider]}
              >
                <Text style={[ui.memoryTitle, ui.memoryCopy]}>
                  {collection}
                </Text>
                <Text style={ui.caption}>{count}</Text>
              </View>
            ))}
          </View>
        </View>
      )}
      <Text accessibilityRole="header" style={style.heading}>
        Activity
      </Text>
      {!groups.size && (
        <View style={style.panel}>
          <Empty
            title="Your timeline is empty"
            body="Saved memories will appear here by date."
          />
        </View>
      )}
      {[...groups].map(([date, items]) => (
        <View key={date} style={style.section}>
          <Text style={ui.label}>{date}</Text>
          <MemoryList memories={items} open={open} />
        </View>
      ))}
    </View>
  );
}

const style = StyleSheet.create({
  stack: { gap: 22 },
  section: { gap: 10 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heading: {
    fontSize: 20,
    fontWeight: '700',
    color: color.ink,
    letterSpacing: -0.45,
    flexShrink: 1,
  },
  link: { fontSize: 14, fontWeight: '700', color: color.green, flexShrink: 1 },
  panel: {
    backgroundColor: color.paper,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 17,
    overflow: 'hidden',
  },
  hero: {
    overflow: 'hidden',
    backgroundColor: color.dark,
    borderRadius: 24,
    padding: 19,
    gap: 16,
  },
  heroIcon: {
    height: 38,
    width: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#30594A',
  },
  heroTitle: {
    color: '#F4F7EF',
    fontSize: 38,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -1.65,
  },
  ringOuter: {
    position: 'absolute',
    right: -69,
    top: -55,
    width: 245,
    height: 245,
    borderRadius: 140,
    borderWidth: 1,
    borderColor: '#4D7464',
  },
  ringInner: {
    position: 'absolute',
    right: -45,
    top: -30,
    width: 195,
    height: 195,
    borderRadius: 105,
    borderWidth: 1,
    borderColor: '#4D7464',
  },
  askBar: {
    minHeight: 50,
    borderRadius: 13,
    backgroundColor: '#F2F5ED',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    gap: 9,
  },
  askText: { fontSize: 14, color: color.dark, fontWeight: '600', flex: 1 },
  quick: { flexDirection: 'row', gap: 8 },
  quickItem: {
    flex: 1,
    minHeight: 78,
    gap: 6,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.paper,
    borderRadius: 15,
    alignItems: 'center',
  },
  quickLabel: { color: color.ink, fontWeight: '600', fontSize: 12 },
  stats: { flexDirection: 'row', paddingVertical: 14 },
  stat: { flex: 1, alignItems: 'center', gap: 3, paddingHorizontal: 3 },
  statDivider: { borderLeftColor: color.line, borderLeftWidth: 1 },
  statValue: {
    fontSize: 24,
    fontWeight: '700',
    color: color.ink,
    letterSpacing: -0.65,
  },
  chips: { gap: 7 },
  chat: { flex: 1, width: '100%', maxWidth: 780, alignSelf: 'center' },
  chatToolbar: {
    alignItems: 'flex-end',
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  chatMessages: { flex: 1 },
  chatContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 21,
  },
  questionBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    borderRadius: 16,
    padding: 12,
    backgroundColor: color.dark,
  },
  questionText: { color: color.white, fontSize: 15, lineHeight: 22 },
  reply: { gap: 8, alignItems: 'stretch' },
  answerText: { fontSize: 15, color: color.ink, lineHeight: 23 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  chatInput: {
    flex: 1,
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.paper,
    color: color.ink,
    fontSize: 16,
    paddingHorizontal: 12,
  },
  send: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: color.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  askIntro: {
    gap: 10,
    backgroundColor: color.soft,
    padding: 17,
    borderRadius: 17,
  },
  paragraph: { fontSize: 15, color: color.muted, lineHeight: 23 },
  result: {
    backgroundColor: color.paper,
    borderRadius: 15,
    padding: 15,
    gap: 10,
    borderWidth: 1,
    borderColor: color.line,
  },
  sourceImage: {
    width: '100%',
    height: 190,
    borderRadius: 8,
    backgroundColor: color.bg,
  },
  sourceTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: color.ink },
  source: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    alignItems: 'center',
    minHeight: 28,
  },
  overdue: { color: color.warning },
});
