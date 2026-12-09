import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { createSound } from 'react-native-nitro-sound';
import ReactNativeBlobUtil from 'react-native-blob-util';
import {
  isErrorWithCode,
  errorCodes,
  keepLocalCopy,
  pick,
  types,
} from '@react-native-documents/picker';
import {
  categorize,
  collections,
  kinds,
  safeUrl,
  validDate,
  defaultReminderTime,
  suggestedReminder,
  type Asset,
  type Kind,
  type Memory,
} from './memory';
import { Action, Chip, Field, color, styles as ui } from './ui';
import { ReminderPicker } from './ReminderPicker';
import { ReminderTimePicker } from './ReminderTimePicker';
import { requestReminderPermission } from './reminders';

export type Draft = Omit<Memory, 'id' | 'createdAt' | 'updatedAt' | 'favorite'>;

export function Capture({
  initialKind,
  initialUrl,
  initialText,
  initialAsset,
  memory,
  onSave,
}: {
  initialKind: Kind;
  initialUrl?: string;
  initialText?: string;
  initialAsset?: Asset;
  memory?: Memory;
  onSave: (draft: Draft) => Promise<void>;
}) {
  const [kind, setKind] = useState(memory?.kind || initialKind);
  const [title, setTitle] = useState(
    memory?.title ||
      initialAsset?.name.replace(/\.[^.]+$/, '').slice(0, 120) ||
      initialText?.split('\n')[0].slice(0, 120) ||
      '',
  );
  const [body, setBody] = useState(memory?.body || initialText || '');
  const [collection, setCollection] = useState(memory?.collection || '');
  const [reminder, setReminder] = useState(memory?.reminder || '');
  const [reminderTime, setReminderTime] = useState(
    memory?.reminderTime || defaultReminderTime,
  );
  const [url, setUrl] = useState(memory?.url || initialUrl || '');
  const [asset, setAsset] = useState(memory?.asset || initialAsset);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);
  const [recording, setRecording] = useState(false);
  const recordingPath = useRef<string | undefined>(undefined);
  const recorder = useRef<ReturnType<typeof createSound> | undefined>(
    undefined,
  );
  const recordingLimit = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const temporary = useRef<Asset | undefined>(initialAsset);
  const mounted = useRef(true);
  const permissionTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const askedForReminder = useRef(false);

  function askForReminder() {
    clearTimeout(permissionTimer.current);
    permissionTimer.current = undefined;
    if (askedForReminder.current) return;
    askedForReminder.current = true;
    return requestReminderPermission().catch(() => undefined);
  }

  function changeReminder(date: string) {
    setReminder(date);
    clearTimeout(permissionTimer.current);
    permissionTimer.current = undefined;
    if (!date) setReminderTime(defaultReminderTime);
    else if (date !== reminder && !askedForReminder.current) {
      permissionTimer.current = setTimeout(askForReminder, 350);
    }
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimeout(permissionTimer.current);
      clearTimeout(recordingLimit.current);
      discard(temporary.current);
      if (recordingPath.current) {
        const path = recordingPath.current;
        recordingPath.current = undefined;
        recorder.current
          ?.stopRecorder()
          .catch(() => undefined)
          .finally(() => unlink(path));
      }
    };
  }, []);

  function stage(next?: Asset) {
    if (!mounted.current) {
      discard(next);
      return;
    }
    discard(temporary.current);
    temporary.current = next;
    setAsset(next);
  }

  async function takePhoto() {
    if (operation.current) return;
    operation.current = true;
    setPending(true);
    try {
      const result = await launchCamera({
        mediaType: 'photo',
        quality: 0.8,
        maxWidth: 2200,
        maxHeight: 2200,
      });
      if (result.didCancel) return;
      const photo = result.assets?.[0];
      if (!photo?.uri) throw new Error('Camera capture failed');
      if (!photo.uri.startsWith('file://'))
        throw new Error('Camera did not return a local file');
      const source = decodeURIComponent(photo.uri.slice(7));
      const extension =
        /\.[a-z0-9]{1,8}$/i.exec(photo.fileName || source)?.[0] || '.jpg';
      const destination =
        ReactNativeBlobUtil.fs.dirs.DocumentDir +
        '/photo-' +
        Date.now() +
        extension;
      try {
        await ReactNativeBlobUtil.fs.cp(source, destination);
      } catch (copyError) {
        unlink(destination);
        throw copyError;
      }
      stage({
        uri: 'file://' + encodeURI(destination),
        name: photo.fileName || 'Camera photo.jpg',
        mime: photo.type || 'image/jpeg',
      });
      setTitle(
        current => current || (kind === 'Receipt' ? 'Receipt' : 'Camera photo'),
      );
      setError('');
    } catch {
      if (mounted.current)
        setError(
          'Could not capture a photo. Check camera permission and try again.',
        );
    } finally {
      operation.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function toggleRecording() {
    if (operation.current) return;
    operation.current = true;
    setPending(true);
    try {
      const sound = recorder.current ?? (recorder.current = createSound());
      const existingPath = recordingPath.current;
      if (existingPath) {
        recordingPath.current = undefined;
        clearTimeout(recordingLimit.current);
        try {
          await sound.stopRecorder();
          if (
            Number((await ReactNativeBlobUtil.fs.stat(existingPath)).size) >
            25 * 1024 * 1024
          )
            throw new Error('Recording too large');
          stage({
            uri: 'file://' + existingPath,
            name: 'Voice note.m4a',
            mime: 'audio/mp4',
          });
          setTitle(current => current || 'Voice note');
        } catch {
          unlink(existingPath);
          throw new Error('Recording failed');
        } finally {
          setRecording(false);
        }
      } else {
        if (
          Platform.OS === 'android' &&
          (await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
          )) !== PermissionsAndroid.RESULTS.GRANTED
        ) {
          setError('Allow microphone access to record a voice note.');
          return;
        }
        if (!mounted.current) return;
        const path =
          ReactNativeBlobUtil.fs.dirs.DocumentDir +
          '/voice-' +
          Date.now() +
          '.m4a';
        await sound.startRecorder(path);
        if (!mounted.current) {
          await sound.stopRecorder().catch(() => undefined);
          unlink(path);
          return;
        }
        recordingPath.current = path;
        recordingLimit.current = setTimeout(toggleRecording, 10 * 60 * 1000);
        setRecording(true);
      }
      setError('');
    } catch {
      if (mounted.current)
        setError(
          'Could not record audio. Check microphone access and available storage.',
        );
    } finally {
      operation.current = false;
      if (mounted.current) setPending(false);
    }
  }
  const attachment = kind !== 'Note' && kind !== 'Link';
  const suggestion = !reminder.trim() && suggestedReminder(title + '\n' + body);

  async function importAsset() {
    if (operation.current) return;
    operation.current = true;
    setPending(true);
    try {
      const filters =
        kind === 'Photo'
          ? [types.images]
          : kind === 'Voice'
          ? [types.audio]
          : kind === 'Receipt'
          ? [types.images, types.pdf]
          : [types.allFiles];
      const [file] = await pick({ type: filters, allowMultiSelection: false });
      if (!file) return;
      if (file.size != null && file.size > 25 * 1024 * 1024) {
        setError('Choose an attachment smaller than 25 MB.');
        return;
      }
      const name = file.name || 'Attachment';
      const [copy] = await keepLocalCopy({
        destination: 'documentDirectory',
        files: [
          {
            uri: file.uri,
            fileName:
              Date.now() +
              '-' +
              name.replace(/[^\p{L}\p{N}_.-]/gu, '_').slice(-100),
          },
        ],
      });
      if (copy.status !== 'success') throw new Error('Copy failed');
      const copied = { uri: copy.localUri, name, mime: file.type || undefined };
      const path = decodeURI(copy.localUri.replace(/^file:\/\//, ''));
      const stat = await ReactNativeBlobUtil.fs
        .stat(path)
        .catch(() => undefined);
      if (!stat) {
        discard(copied);
        throw new Error('Could not read attachment size');
      }
      const size = Number(stat.size);
      if (size > 25 * 1024 * 1024) {
        discard(copied);
        setError('Choose an attachment smaller than 25 MB.');
        return;
      }
      stage(copied);
      setTitle(
        current => current || name.replace(/\.[^.]+$/, '').slice(0, 120),
      );
      if (/\.(txt|md|csv|json)$/i.test(name) && size <= 64 * 1024) {
        const imported = await ReactNativeBlobUtil.fs
          .readFile(path, 'utf8')
          .catch(() => '');
        if (mounted.current && imported)
          setBody(current => current || imported.slice(0, 20000));
      }
      setError('');
    } catch (reason) {
      if (
        !isErrorWithCode(reason) ||
        reason.code !== errorCodes.OPERATION_CANCELED
      ) {
        Alert.alert(
          'Could not import file',
          'Check that the file is available on this device and try again.',
        );
      }
    } finally {
      operation.current = false;
      setPending(false);
    }
  }

  async function save() {
    if (operation.current) return;
    const trimmed = title.trim();
    const link = kind === 'Link' ? safeUrl(url) : undefined;
    if (!trimmed) {
      setError('Enter a title.');
      return;
    }
    if (kind === 'Note' && !body.trim()) {
      setError('Write something in the note.');
      return;
    }
    if (kind === 'Link' && !link) {
      setError('Enter a valid http or https URL.');
      return;
    }
    if (attachment && !asset) {
      setError('Choose a file to attach.');
      return;
    }
    if (reminder.trim() && !validDate(reminder.trim())) {
      setError('Enter a valid date in YYYY-MM-DD format.');
      return;
    }
    setError('');
    operation.current = true;
    setPending(true);
    const staged = temporary.current;
    temporary.current = undefined;
    try {
      if (permissionTimer.current) await askForReminder();
      await onSave({
        kind,
        title: trimmed,
        body: body.trim(),
        url: link,
        asset: attachment ? asset : undefined,
        collection:
          collection.trim() ||
          categorize(trimmed + ' ' + body + ' ' + (link || ''), kind),
        reminder: reminder.trim() || undefined,
        reminderTime: reminder ? reminderTime : undefined,
      });
    } catch {
      temporary.current = staged;
      setError(
        'Could not save the memory. Check your connection and try again.',
      );
    } finally {
      operation.current = false;
      setPending(false);
    }
  }

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={style.content}
    >
      {!memory && (
        <View style={style.chips}>
          {kinds.map(item => (
            <Chip
              key={item}
              label={item}
              selected={kind === item}
              onPress={() => {
                if (operation.current || recording || item === kind) return;
                setKind(item);
                stage();
                setError('');
              }}
            />
          ))}
        </View>
      )}
      {attachment && (
        <View style={style.attachment}>
          <Text style={ui.memoryTitle}>
            {asset?.name ||
              (kind === 'Voice' ? 'Audio attachment' : 'Attachment')}
          </Text>
          <Action
            label={
              asset
                ? 'Replace file'
                : kind === 'Photo'
                ? 'Choose image'
                : kind === 'Voice'
                ? 'Import audio'
                : 'Browse files'
            }
            onPress={importAsset}
            secondary
            disabled={pending || recording}
          />
          {(kind === 'Photo' || kind === 'Receipt') && (
            <Action
              label="Take photo"
              onPress={takePhoto}
              secondary
              disabled={pending}
            />
          )}
          {kind === 'Voice' && (
            <Action
              label={recording ? 'Stop recording' : 'Record audio'}
              onPress={toggleRecording}
              secondary
              disabled={pending}
            />
          )}
        </View>
      )}
      <Field
        label="Title"
        value={title}
        onChangeText={setTitle}
        maxLength={120}
        placeholder="Give this memory a name"
      />
      {kind === 'Link' && (
        <Field
          label="Link"
          value={url}
          onChangeText={setUrl}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={2048}
          placeholder="https://example.com"
        />
      )}
      <Field
        label={kind === 'Note' ? 'Note' : 'Notes or transcript'}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={20000}
        placeholder={
          kind === 'Note'
            ? 'What do you want to remember?'
            : 'Add searchable context'
        }
      />
      <Field
        label="Collection"
        value={collection}
        onChangeText={setCollection}
        maxLength={40}
        placeholder="Choose or name a collection"
      />
      <View style={style.chips}>
        {collections.map(item => (
          <Chip
            key={item}
            label={item}
            selected={collection === item}
            onPress={() =>
              setCollection(current => (current === item ? '' : item))
            }
          />
        ))}
      </View>
      <ReminderPicker value={reminder} onChange={changeReminder} />
      <ReminderTimePicker
        value={reminderTime}
        enabled={!!reminder}
        onChange={setReminderTime}
      />
      {!!suggestion && (
        <Action
          secondary
          label={'Use suggested date · ' + suggestion}
          onPress={() => changeReminder(suggestion)}
        />
      )}
      {!!error && (
        <Text accessibilityLiveRegion="polite" style={style.error}>
          {error}
        </Text>
      )}
      <Action
        label={pending ? 'Working…' : memory ? 'Save changes' : 'Save memory'}
        onPress={save}
        disabled={pending || recording}
      />
    </ScrollView>
  );
}

function unlink(path: string) {
  ReactNativeBlobUtil.fs.unlink(path).catch(() => undefined);
}

function discard(asset?: Asset) {
  if (asset?.uri.startsWith('file://')) unlink(decodeURI(asset.uri.slice(7)));
}

const style = StyleSheet.create({
  content: {
    padding: 20,
    gap: 17,
    paddingBottom: 44,
    width: '100%',
    maxWidth: 780,
    alignSelf: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  attachment: {
    gap: 10,
    borderRadius: 16,
    padding: 14,
    backgroundColor: color.soft,
  },
  error: { color: color.warning, fontSize: 14 },
});
