import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  DeviceEventEmitter,
  Image,
  KeyboardAvoidingView,
  Linking,
  NativeModules,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { authError, restoreSession, type Session } from './src/auth';
import { AccountScreen } from './src/AccountScreen';
import { cloudLibrary, type CloudLibrary } from './src/cloudLibrary';
import {
  clearAccountNotifications,
  requestReminderPermission,
} from './src/reminders';
import { useReminders } from './src/useReminders';
import { brandBackground, RecallixMark } from './src/RecallixMark';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Capture, type Draft } from './src/Capture';
import { Profile, ProfileSettings } from './src/Profile';
import { Ask, Home, Library, Timeline } from './src/Screens';
import {
  dateLabel,
  defaultReminderTime,
  safeUrl,
  type Asset,
  type Kind,
  type Memory,
} from './src/memory';
import {
  Action,
  GlyphButton,
  Icon,
  color,
  kindIcon,
  styles as ui,
  type IconName,
} from './src/ui';

type Tab = 'Home' | 'Memories' | 'Ask' | 'Timeline' | 'Profile';
type Overlay =
  | {
      screen: 'capture';
      kind: Kind;
      id?: string;
      url?: string;
      text?: string;
      asset?: Asset;
    }
  | { screen: 'detail'; id: string }
  | { screen: 'settings' };
const tabs: { label: Tab; icon: IconName }[] = [
  { label: 'Home', icon: 'home' },
  { label: 'Memories', icon: 'library' },
  { label: 'Ask', icon: 'spark' },
  { label: 'Timeline', icon: 'timeline' },
  { label: 'Profile', icon: 'profile' },
];
type SharedItem = Partial<Asset> & { text?: string };
const shareInbox =
  Platform.OS === 'android'
    ? (NativeModules.RecallixShareInbox as
        | { consume: () => Promise<SharedItem | null> }
        | undefined)
    : undefined;

function attachmentPath(uri: string) {
  return decodeURI(uri.replace(/^file:\/\//, ''));
}

async function removeAttachment(memory: Memory) {
  if (memory.asset?.uri.startsWith('file://')) {
    await ReactNativeBlobUtil.fs
      .unlink(attachmentPath(memory.asset.uri))
      .catch(() => undefined);
  }
}

function Workspace({
  session,
  onSignOut,
}: {
  session: Session;
  onSignOut: () => void;
}) {
  const library = useMemo(() => cloudLibrary(session), [session]);
  const [tab, setTab] = useState<Tab>('Home');
  const [overlay, setOverlay] = useState<Overlay>();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const [busy, setBusy] = useState(false);
  const [savedAt, setSavedAt] = useState<number>();
  useEffect(() => {
    if (savedAt === undefined) return;
    const timeout = setTimeout(() => setSavedAt(undefined), 1800);
    return () => clearTimeout(timeout);
  }, [savedAt]);
  const [inbox, setInbox] = useState<SharedItem[]>([]);
  const { count, opened, setOpened, scheduleError } = useReminders(
    memories,
    status === 'ready',
    tab === 'Timeline' && !overlay,
    session.account.id,
  );
  useEffect(() => {
    if (!opened || status !== 'ready') return;
    if (memories.some(memory => memory.id === opened))
      setOverlay({ screen: 'detail', id: opened });
    else setTab('Timeline');
    setOpened(undefined);
  }, [opened, status, memories, setOpened]);
  const records = useRef<Memory[]>([]);
  const writing = useRef(false);
  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const saved = await library.load();
      records.current = saved;
      setMemories(saved);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [library]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    if (!shareInbox) return;
    const native = shareInbox;
    function consume() {
      native
        .consume()
        .then(item => {
          if (item) setInbox(current => [...current, item]);
        })
        .catch(() =>
          Alert.alert(
            'Could not import shared item',
            'Try sharing a smaller file or saving it from Files.',
          ),
        );
    }
    consume();
    const listener = DeviceEventEmitter.addListener(
      'RecallixShareReceived',
      consume,
    );
    const activation = AppState.addEventListener('change', state => {
      if (state === 'active') consume();
    });
    return () => {
      listener.remove();
      activation.remove();
    };
  }, []);

  useEffect(() => {
    const item = inbox[0];
    if (status !== 'ready' || overlay || !item) return;
    if (item.uri && item.name) {
      const kind = item.mime?.startsWith('image/')
        ? 'Photo'
        : item.mime?.startsWith('audio/')
        ? 'Voice'
        : 'File';
      setOverlay({
        screen: 'capture',
        kind,
        asset: { uri: item.uri, name: item.name, mime: item.mime },
      });
    } else if (item.text) {
      const link = safeUrl(item.text);
      setOverlay(
        link
          ? { screen: 'capture', kind: 'Link', url: link }
          : { screen: 'capture', kind: 'Note', text: item.text },
      );
    }
    setInbox(current => current.slice(1));
  }, [status, overlay, inbox]);

  async function update(transform: (current: Memory[]) => Promise<Memory[]>) {
    if (writing.current || status !== 'ready')
      throw new Error('Library unavailable');
    writing.current = true;
    setBusy(true);
    try {
      const next = await transform(records.current);
      records.current = next;
      setMemories(next);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function close() {
    if (writing.current) return;
    if (overlay?.screen === 'capture' && overlay.id)
      setOverlay({ screen: 'detail', id: overlay.id });
    else setOverlay(undefined);
  }

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (overlay) {
        close();
        return true;
      }
      if (tab !== 'Home') {
        setTab('Home');
        return true;
      }
      return false;
    });
    return () => back.remove();
  });

  function open(memory: Memory) {
    setOverlay({ screen: 'detail', id: memory.id });
  }
  function add(kind: Kind) {
    setOverlay({ screen: 'capture', kind });
  }
  const selected =
    overlay && 'id' in overlay
      ? memories.find(item => item.id === overlay.id)
      : undefined;

  async function save(draft: Draft) {
    const now = Date.now();
    const memory: Memory = selected
      ? { ...selected, ...draft, updatedAt: now }
      : {
          ...draft,
          id: now.toString(36) + '-' + Math.random().toString(36).slice(2),
          favorite: false,
          createdAt: now,
          updatedAt: now,
        };
    await update(async current => {
      const saved = await library.save(memory, selected);
      return [saved, ...current.filter(item => item.id !== memory.id)].sort(
        (a, b) => b.createdAt - a.createdAt,
      );
    });
    if (!session.demoMemories) await removeAttachment(memory);
    if (selected) {
      open(memory);
    } else {
      setTab('Home');
      setOverlay(undefined);
      setSavedAt(Date.now());
    }
  }

  function favorite(memory: Memory) {
    update(async current => {
      const saved = await library.save(
        { ...memory, favorite: !memory.favorite },
        memory,
      );
      return current.map(item => (item.id === saved.id ? saved : item));
    }).catch(() => Alert.alert('Could not update favorite', 'Try again.'));
  }

  function remove(memory: Memory) {
    Alert.alert('Delete memory?', memory.title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await update(async current => {
              await library.remove(memory);
              return current.filter(item => item.id !== memory.id);
            });
            setOverlay(undefined);
          } catch {
            Alert.alert('Could not delete memory', 'Try again.');
          }
        },
      },
    ]);
  }

  const title =
    overlay?.screen === 'capture'
      ? selected
        ? 'Edit memory'
        : 'New memory'
      : overlay?.screen === 'detail'
      ? 'Memory'
      : overlay?.screen === 'settings'
      ? 'Settings'
      : tab;
  const shared = { memories, open };
  return (
    <SafeAreaView style={style.safe} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar barStyle="dark-content" />
      <KeyboardAvoidingView
        style={style.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={style.header}>
          {!!overlay && (
            <GlyphButton name="back" label="Back" onPress={close} />
          )}
          {!overlay && tab === 'Home' && (
            <View style={style.brandTile}>
              <RecallixMark />
            </View>
          )}
          <Text accessibilityRole="header" style={style.headerTitle}>
            {!overlay && tab === 'Home' ? 'recallix' : title}
          </Text>
          {!overlay && tab !== 'Profile' && status === 'ready' && (
            <GlyphButton
              name="plus"
              label="New memory"
              onPress={() => add('Note')}
            />
          )}
          {!overlay && tab === 'Home' && status === 'ready' && (
            <View>
              <GlyphButton
                name="bell"
                label={
                  count
                    ? 'Timeline and reminders, ' + count + ' unread'
                    : 'Timeline and reminders'
                }
                onPress={() => setTab('Timeline')}
              />
              {count > 0 && (
                <View
                  pointerEvents="none"
                  accessible={false}
                  style={style.reminderBadge}
                >
                  <Text style={style.reminderBadgeText}>
                    {count > 99 ? '99+' : count}
                  </Text>
                </View>
              )}
            </View>
          )}
          {overlay?.screen === 'detail' && selected && (
            <GlyphButton
              name="star"
              label={
                selected.favorite ? 'Remove from favorites' : 'Add to favorites'
              }
              onPress={() => {
                if (!busy) favorite(selected);
              }}
            />
          )}
        </View>
        {!overlay && tab === 'Home' && savedAt !== undefined && (
          <View pointerEvents="none" style={style.savedBanner}>
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={style.savedText}
            >
              Memory saved
            </Text>
          </View>
        )}
        {status === 'loading' && (
          <View style={style.center}>
            <ActivityIndicator
              color={color.green}
              accessibilityLabel="Loading memories"
            />
          </View>
        )}
        {status === 'error' && (
          <View style={style.center}>
            <Text style={ui.memoryTitle}>Could not open your library</Text>
            <Action label="Try again" onPress={load} />
            <Action label="Sign out" secondary onPress={onSignOut} />
          </View>
        )}
        {status === 'ready' && overlay?.screen === 'capture' && (
          <Capture
            key={selected?.id || overlay.kind}
            initialKind={overlay.kind}
            initialUrl={overlay.url}
            initialText={overlay.text}
            initialAsset={overlay.asset}
            memory={selected}
            onSave={save}
          />
        )}
        {status === 'ready' && (
          <ScrollView
            style={[style.safe, (overlay || tab === 'Ask') && style.hidden]}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={style.content}
          >
            {tab === 'Home' && (
              <Home
                {...shared}
                add={add}
                ask={() => setTab('Ask')}
                browse={() => setTab('Memories')}
              />
            )}
            {tab === 'Memories' && <Library {...shared} />}
            {tab === 'Profile' && (
              <Profile
                session={session}
                memories={memories}
                onRefresh={load}
                onSignOut={onSignOut}
                openSettings={() => setOverlay({ screen: 'settings' })}
              />
            )}
            {tab === 'Timeline' && (
              <Timeline {...shared} scheduleError={scheduleError} />
            )}
          </ScrollView>
        )}
        {status === 'ready' && (
          <View
            style={[style.safe, (overlay || tab !== 'Ask') && style.hidden]}
          >
            <Ask
              memories={memories}
              ask={library.ask}
              attachmentUrl={library.attachmentUrl}
              openSource={id => {
                library
                  .get(id)
                  .then(memory => {
                    const current = records.current.find(
                      item => item.id === id,
                    );
                    if (current && current.updatedAt > memory.updatedAt) {
                      open(current);
                      return;
                    }
                    const next = [
                      memory,
                      ...records.current.filter(item => item.id !== id),
                    ].sort((a, b) => b.createdAt - a.createdAt);
                    records.current = next;
                    setMemories(next);
                    open(memory);
                  })
                  .catch(() =>
                    Alert.alert(
                      'Could not open source',
                      'This memory may have been removed.',
                    ),
                  );
              }}
            />
          </View>
        )}
        {status === 'ready' && overlay && overlay.screen !== 'capture' && (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={style.safe}
            contentContainerStyle={style.content}
          >
            {overlay?.screen === 'detail' && selected && (
              <Detail
                key={selected.id}
                memory={selected}
                library={library}
                onIndexed={item => {
                  const current = records.current.find(
                    memory => memory.id === item.id,
                  );
                  if (!current || current.updatedAt > item.updatedAt) return;
                  const next = records.current.map(memory =>
                    memory.id === item.id ? item : memory,
                  );
                  records.current = next;
                  setMemories(next);
                }}
                busy={busy}
                edit={() =>
                  setOverlay({
                    screen: 'capture',
                    id: selected.id,
                    kind: selected.kind,
                  })
                }
                remove={() => remove(selected)}
              />
            )}
            {overlay?.screen === 'settings' && <ProfileSettings />}
          </ScrollView>
        )}
        {!overlay && status === 'ready' && (
          <View style={style.nav} accessibilityRole="tablist">
            {tabs.map(item => (
              <Pressable
                key={item.label}
                accessibilityRole="tab"
                accessibilityState={{ selected: tab === item.label }}
                onPress={() => setTab(item.label)}
                style={style.tab}
              >
                <View
                  style={[style.navIcon, tab === item.label && style.navActive]}
                >
                  <Icon
                    name={item.icon}
                    tint={tab === item.label ? color.green : color.muted}
                    size={22}
                  />
                </View>
                <Text
                  style={[
                    style.navLabel,
                    tab === item.label && style.navLabelActive,
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Detail({
  memory,
  library,
  onIndexed,
  edit,
  remove,
  busy,
}: {
  memory: Memory;
  library: CloudLibrary;
  onIndexed: (memory: Memory) => void;
  edit: () => void;
  remove: () => void;
  busy: boolean;
}) {
  const url = memory.url && safeUrl(memory.url);
  const [imageUrl, setImageUrl] = useState('');
  const [opening, setOpening] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const onIndexedRef = useRef(onIndexed);
  onIndexedRef.current = onIndexed;
  useEffect(() => {
    let active = true;
    const refresh = () =>
      library
        .get(memory.id)
        .then(current => {
          if (
            active &&
            current.updatedAt === memory.updatedAt &&
            current.indexStatus !== memory.indexStatus
          )
            onIndexedRef.current(current);
        })
        .catch(() => undefined);
    refresh();
    const timer =
      memory.indexStatus === 'processing'
        ? setInterval(refresh, 5000)
        : undefined;
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [library, memory.id, memory.updatedAt, memory.indexStatus]);
  async function reindex() {
    if (!library.reindex || indexing) return;
    setIndexing(true);
    try {
      onIndexedRef.current(await library.reindex(memory.id));
    } catch {
      Alert.alert(
        'Could not start indexing',
        'Check your connection and try again.',
      );
    } finally {
      setIndexing(false);
    }
  }
  useEffect(() => {
    let active = true;
    if (
      memory.asset &&
      (memory.kind === 'Photo' || memory.asset.mime?.startsWith('image/'))
    ) {
      library
        .attachmentUrl(memory.id)
        .then(value => {
          if (active) setImageUrl(value);
        })
        .catch(() => undefined);
    }
    return () => {
      active = false;
    };
  }, [library, memory]);
  async function preview() {
    if (!memory.asset || opening) return;
    setOpening(true);
    try {
      const remote = await library.attachmentUrl(memory.id);
      const path = remote.startsWith('file://')
        ? attachmentPath(remote)
        : await downloadPreview(remote);
      if (Platform.OS === 'android')
        await ReactNativeBlobUtil.android.actionViewIntent(
          path,
          memory.asset.mime || 'application/octet-stream',
        );
      else ReactNativeBlobUtil.ios.previewDocument(path);
    } catch {
      Alert.alert(
        'Could not open attachment',
        'Check your connection and try again.',
      );
    } finally {
      setOpening(false);
    }
  }
  async function downloadPreview(remote: string) {
    const filename = (memory.asset?.name || 'attachment')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(-96);
    const target =
      ReactNativeBlobUtil.fs.dirs.CacheDir +
      '/recallix-' +
      memory.id +
      '-' +
      Date.now() +
      '-' +
      filename;
    const result = await ReactNativeBlobUtil.config({ path: target }).fetch(
      'GET',
      remote,
    );
    if (result.info().status !== 200) {
      await ReactNativeBlobUtil.fs.unlink(target).catch(() => undefined);
      throw new Error('Download failed');
    }
    return target;
  }
  return (
    <View style={style.stack}>
      <View style={ui.tile}>
        <Icon name={kindIcon[memory.kind]} tint={color.green} />
      </View>
      <View style={style.detailTitle}>
        <Text accessibilityRole="header" selectable style={style.heading}>
          {memory.title}
        </Text>
        <Text style={ui.caption}>
          {[
            memory.kind,
            memory.collection,
            'Saved ' + dateLabel(memory.createdAt, true),
            memory.favorite ? 'Favorite' : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      {!!memory.reminder && (
        <View style={style.reminder}>
          <Icon name="bell" tint={color.green} size={18} />
          <Text style={ui.label}>
            Reminder · {memory.reminder} ·{' '}
            {memory.reminderTime || defaultReminderTime}
          </Text>
        </View>
      )}
      {!!library.reindex && (
        <View style={style.detailTitle}>
          <Text style={ui.caption}>
            {memory.indexStatus === 'ready'
              ? 'Ready for Ask'
              : memory.indexStatus === 'limited'
              ? 'Ready for Ask · Some attachment text could not be extracted'
              : memory.indexStatus === 'processing'
              ? 'Preparing this memory for Ask…'
              : memory.indexStatus === 'failed'
              ? 'Indexing failed'
              : 'This memory has not been indexed yet'}
          </Text>
          {(!memory.indexStatus ||
            memory.indexStatus === 'failed' ||
            memory.indexStatus === 'limited' ||
            (memory.indexStatus === 'processing' &&
              Date.now() - memory.updatedAt > 40 * 60 * 1000)) && (
            <Action
              secondary
              label={indexing ? 'Starting…' : 'Index this memory'}
              onPress={reindex}
              disabled={indexing || busy}
            />
          )}
        </View>
      )}
      {!!memory.body && (
        <Text selectable style={style.body}>
          {memory.body}
        </Text>
      )}
      {!!url && (
        <Action
          secondary
          label="Open saved link"
          onPress={() =>
            Linking.openURL(url).catch(() => Alert.alert('Could not open link'))
          }
        />
      )}
      {!!memory.asset && (
        <View style={style.stack}>
          {!!imageUrl && (
            <Image
              accessibilityLabel={memory.asset.name}
              source={{ uri: imageUrl }}
              resizeMode="contain"
              style={style.photo}
            />
          )}
          <Action
            secondary
            label={'Open ' + memory.asset.name}
            onPress={preview}
            disabled={opening}
          />
        </View>
      )}
      <View style={style.actions}>
        <Action label="Edit memory" onPress={edit} disabled={busy} />
        <Action secondary label="Delete" onPress={remove} disabled={busy} />
      </View>
    </View>
  );
}

export default function App() {
  const [session, setSession] = useState<Session>();
  const [loading, setLoading] = useState(true);
  const [restoreError, setRestoreError] = useState('');
  const signingOut = useRef(false);
  const restore = useCallback(() => {
    setLoading(true);
    setRestoreError('');
    restoreSession()
      .then(setSession)
      .catch(error => setRestoreError(authError(error)))
      .finally(() => setLoading(false));
  }, []);
  useEffect(restore, [restore]);
  useEffect(() => {
    requestReminderPermission(true).catch(() => undefined);
  }, []);

  async function exit(accountSession: Session) {
    if (signingOut.current) return;
    signingOut.current = true;
    try {
      await accountSession.signOut();
      setLoading(true);
      setSession(undefined);
      await clearAccountNotifications().catch(() => undefined);
      const cache = ReactNativeBlobUtil.fs.dirs.CacheDir;
      const files = await ReactNativeBlobUtil.fs.ls(cache).catch(() => []);
      await Promise.all(
        files
          .filter(name => name.startsWith('recallix-'))
          .map(name =>
            ReactNativeBlobUtil.fs
              .unlink(cache + '/' + name)
              .catch(() => undefined),
          ),
      );
    } catch {
      Alert.alert('Could not finish signing out', 'Try again.');
    } finally {
      signingOut.current = false;
      setLoading(false);
    }
  }

  return (
    <SafeAreaProvider>
      {loading ? (
        <SafeAreaView style={style.safe}>
          <ActivityIndicator
            accessibilityLabel="Loading account"
            color={color.green}
          />
        </SafeAreaView>
      ) : restoreError ? (
        <SafeAreaView style={[style.safe, style.content]}>
          <Text style={style.body}>{restoreError}</Text>
          <Action label="Try again" onPress={restore} />
        </SafeAreaView>
      ) : session ? (
        <Workspace
          key={session.account.id}
          session={session}
          onSignOut={() => {
            exit(session);
          }}
        />
      ) : (
        <AccountScreen onSignedIn={setSession} />
      )}
    </SafeAreaProvider>
  );
}

const style = StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.bg },
  hidden: { display: 'none' },
  savedBanner: {
    position: 'absolute',
    top: 62,
    zIndex: 1,
    alignSelf: 'center',
    backgroundColor: color.green,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 10,
  },
  savedText: { color: color.white, fontSize: 14, fontWeight: '700' },
  reminderBadge: {
    position: 'absolute',
    right: -4,
    top: -4,
    borderRadius: 10,
    minWidth: 18,
    minHeight: 18,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.green,
    borderColor: color.bg,
    borderWidth: 1,
  },
  reminderBadgeText: { color: color.white, fontSize: 10, fontWeight: '800' },
  header: {
    width: '100%',
    maxWidth: 780,
    alignSelf: 'center',
    minHeight: 62,
    paddingHorizontal: 20,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  headerTitle: {
    flex: 1,
    color: color.ink,
    fontSize: 26,
    letterSpacing: -1.05,
    fontWeight: '800',
  },
  brandTile: {
    backgroundColor: brandBackground,
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  content: {
    width: '100%',
    maxWidth: 780,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 30,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    padding: 24,
  },
  nav: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    borderTopWidth: 1,
    borderTopColor: color.line,
    backgroundColor: color.paper,
    paddingHorizontal: 5,
    paddingVertical: 5,
  },
  tab: {
    flex: 1,
    minHeight: 53,
    maxWidth: 145,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  navIcon: {
    width: 44,
    height: 29,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navActive: { backgroundColor: color.soft },
  navLabel: { fontSize: 11, fontWeight: '600', color: color.muted },
  navLabelActive: { color: color.green, fontWeight: '800' },
  heading: {
    color: color.ink,
    fontSize: 29,
    fontWeight: '800',
    letterSpacing: -0.8,
  },
  stack: { gap: 16 },
  detailTitle: { gap: 6 },
  reminder: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: color.soft,
    borderRadius: 11,
    gap: 8,
  },
  body: { fontSize: 16, color: color.ink, lineHeight: 25 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  photo: {
    width: '100%',
    height: 265,
    borderRadius: 13,
    backgroundColor: color.soft,
  },
});
