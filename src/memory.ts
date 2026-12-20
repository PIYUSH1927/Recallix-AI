import { URL } from 'react-native-url-polyfill';

export const kinds = [
  'Note',
  'Photo',
  'File',
  'Voice',
  'Link',
  'Receipt',
] as const;
export type Kind = (typeof kinds)[number];
export type Asset = { uri: string; name: string; mime?: string; key?: string };
export type Memory = {
  id: string;
  kind: Kind;
  title: string;
  body: string;
  collection: string;
  createdAt: number;
  updatedAt: number;
  favorite: boolean;
  reminder?: string;
  reminderTime?: string;
  indexStatus?: 'processing' | 'ready' | 'limited' | 'failed';
  url?: string;
  asset?: Asset;
};

export const collections = [
  'Personal',
  'Work',
  'Learning',
  'Finance',
  'Travel',
  'Ideas',
  'Purchases',
];

export function categorize(content: string, kind: Kind) {
  const text = content.toLowerCase();
  if (
    kind === 'Receipt' ||
    /\b(invoice|warranty|purchase|receipt)\b/.test(text)
  )
    return 'Purchases';
  if (/\b(budget|tax|bank|bill|payment)\b/.test(text)) return 'Finance';
  if (/\b(flight|hotel|trip|travel|airport)\b/.test(text)) return 'Travel';
  if (/\b(course|tutorial|study|bedrock|rag)\b/.test(text)) return 'Learning';
  if (/\b(meeting|job|client|interview|deadline)\b/.test(text)) return 'Work';
  if (/\b(idea|brainstorm|concept)\b/.test(text)) return 'Ideas';
  return '';
}

const stop = new Set(
  'a an and are about any can did do does for from had have how i in is it me much my of on or saved show tell that the there this to was were what when where which who with you'.split(
    ' ',
  ),
);
const synonyms: Record<string, string> = {
  fridge: 'refrigerator',
  bought: 'purchase',
  buy: 'purchase',
  purchased: 'purchase',
  cost: 'price',
  spend: 'price',
  spent: 'price',
  laptop: 'notebook',
  airfare: 'flight',
  aircraft: 'flight',
  parking: 'park',
  parked: 'park',
  tutorial: 'course',
  bill: 'invoice',
};
function tokens(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [])
    .filter(word => !stop.has(word))
    .map(
      word =>
        synonyms[word] ||
        synonyms[word.replace(/s$/, '')] ||
        (word.length > 4 ? word.replace(/s$/, '') : word),
    );
}

export function retrieve(memories: Memory[], query: string) {
  const words = [...new Set(tokens(query))];
  if (!words.length) return [];
  const index = memories.map(memory => ({
    memory,
    title: new Set(tokens(memory.title)),
    context: new Set(
      tokens(
        [
          memory.body,
          memory.collection,
          memory.kind,
          memory.url,
          memory.asset?.name,
        ]
          .filter(Boolean)
          .join(' '),
      ),
    ),
  }));
  const frequencies = words.map(
    word =>
      index.filter(doc => doc.title.has(word) || doc.context.has(word)).length,
  );
  return index
    .map(({ memory, title, context }) => ({
      memory,
      score: words.reduce(
        (score, word, i) =>
          score +
          (title.has(word) ? 4 : context.has(word) ? 1 : 0) *
            (1 + Math.log((index.length + 1) / (frequencies[i] + 1))),
        0,
      ),
    }))
    .filter(result => result.score > 0)
    .sort(
      (a, b) => b.score - a.score || b.memory.createdAt - a.memory.createdAt,
    )
    .map(result => result.memory);
}

export function excerpt(memory: Memory, question: string) {
  const content =
    memory.body || memory.url || memory.asset?.name || memory.title;
  const words = new Set(tokens(question));
  const asksPrice = /\b(how much|price|cost|amount|spend|spent)\b/i.test(
    question,
  );
  const asksDate = /\b(when|what date)\b/i.test(question);
  return (content.match(/[^\n]+?(?:[.!?](?=\s|$)|(?=\n|$))/g) || [content])
    .map((line, index) => ({
      line: line.trim(),
      index,
      score:
        tokens(line).filter(word => words.has(word)).length +
        (asksPrice &&
        /(?:[₹$€£]\s*\d|\d[\d,.]*\s*(?:rupees|inr|usd|dollars|gbp|eur)\b)/i.test(
          line,
        )
          ? 3
          : 0) +
        (asksDate &&
        /\b(?:\d{4}-\d{2}-\d{2}|January|February|March|April|May|June|July|August|September|October|November|December)\b/i.test(
          line,
        )
          ? 2
          : 0),
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 2)
    .sort((a, b) => a.index - b.index)
    .map(row => row.line)
    .join(' ')
    .slice(0, 450);
}

export function dateLabel(ms: number, long = false) {
  return new Date(ms).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(long ? { year: 'numeric' } : {}),
  });
}

export function safeUrl(input: string) {
  try {
    const parsed = new URL(input.trim());
    return /^https?:$/.test(parsed.protocol) &&
      parsed.hostname &&
      !parsed.username &&
      !parsed.password
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export function suggestedReminder(content: string) {
  const date =
    /\b(?:due|deadline|expires?|renews?|departure)\b[^\n\d]{0,36}(\d{4}-\d{2}-\d{2})\b/i.exec(
      content,
    )?.[1];
  return date && validDate(date) ? date : undefined;
}

export const defaultReminderTime = '00:00';

export function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}
