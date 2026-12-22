import ReactNativeBlobUtil from 'react-native-blob-util';
import config from '../aws-config.json';
import { discardDemoAttachment, type Session } from './auth';
import type { Memory } from './memory';

export type CloudAnswer = {
  answer: string;
  listing?: boolean;
  nextCursor?: string;
  sources: {
    number: number;
    id: string;
    title: string;
    excerpt: string;
    image?: boolean;
  }[];
};

export function cloudLibrary(session: Session) {
  const demo = session.demoMemories;
  if (demo)
    return {
      ask: undefined,
      reindex: undefined,
      async get(id: string) {
        const item = demo.get(id);
        if (!item) throw new Error('Memory not found.');
        return item;
      },
      async load() {
        return [...demo.values()].sort((a, b) => b.createdAt - a.createdAt);
      },
      async save(memory: Memory, previous?: Memory) {
        demo.set(memory.id, memory);
        if (previous?.asset?.uri !== memory.asset?.uri)
          await discardDemoAttachment(previous?.asset);
        return memory;
      },
      async remove(memory: Memory) {
        demo.delete(memory.id);
        await discardDemoAttachment(memory.asset);
      },
      async attachmentUrl(id: string) {
        const uri = demo.get(id)?.asset?.uri;
        if (!uri) throw new Error('Attachment not found.');
        return uri;
      },
    };
  async function request<T>(
    path: string,
    method = 'GET',
    body?: unknown,
  ): Promise<T> {
    if (!/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/i.test(config.apiBaseUrl))
      throw new Error('The Recallix API is not configured.');
    const response = await fetch(config.apiBaseUrl.replace(/\/$/, '') + path, {
      method,
      headers: {
        Authorization: 'Bearer ' + (await session.getAccessToken()),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const detail = await response.json().catch(() => null);
      throw new Error(
        detail?.message || 'Could not reach your Recallix library.',
      );
    }
    return response.status === 204
      ? (undefined as T)
      : (response.json() as Promise<T>);
  }

  return {
    async ask(
      question: string,
      history: { question: string; answer?: string; sourceIds?: string[] }[],
    ) {
      const result = await request<CloudAnswer>('/ask', 'POST', {
        question,
        history,
      });
      if (!result.listing) return result;
      const sources = [...result.sources];
      let cursor = result.nextCursor;
      while (cursor) {
        const page = await request<CloudAnswer>('/ask', 'POST', {
          question,
          history,
          cursor,
        });
        sources.push(...page.sources);
        cursor = page.nextCursor;
      }
      const unique = [
        ...new Map(sources.map(source => [source.id, source])).values(),
      ];
      return {
        answer: unique.length
          ? 'You have ' +
            unique.length +
            (unique.length === 1 ? ' saved memory.' : ' saved memories.')
          : 'You have no saved memories yet.',
        sources: unique.map((source, index) => ({
          ...source,
          number: index + 1,
        })),
        listing: true,
      };
    },
    get(id: string) {
      return request<Memory>('/memories/' + encodeURIComponent(id));
    },
    reindex(id: string) {
      return request<Memory>(
        '/memories/' + encodeURIComponent(id) + '/reindex',
        'POST',
      );
    },
    async load() {
      const memories: Memory[] = [];
      let cursor: string | undefined;
      do {
        const page: { items: Memory[]; cursor?: string } = await request(
          '/memories' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
        );
        memories.push(...page.items);
        cursor = page.cursor;
      } while (cursor);
      return memories.sort((a, b) => b.createdAt - a.createdAt);
    },
    async save(memory: Memory, previous?: Memory) {
      const path = '/memories/' + encodeURIComponent(memory.id);
      let asset = memory.asset;
      if (asset && !asset.key) {
        const file = decodeURI(asset.uri.replace(/^file:\/\//, ''));
        const size = Number((await ReactNativeBlobUtil.fs.stat(file)).size);
        const mime = asset.mime || 'application/octet-stream';
        const upload = await request<{ key: string; url: string }>(
          path + '/attachment',
          'POST',
          { size, mime },
        );
        const result = await ReactNativeBlobUtil.fetch(
          'PUT',
          upload.url,
          {
            'Content-Type': mime.toLowerCase(),
            'Content-Length': String(size),
            'If-None-Match': '*',
          },
          ReactNativeBlobUtil.wrap(file),
        );
        if (result.info().status < 200 || result.info().status >= 300)
          throw new Error('Could not upload the attachment.');
        asset = { key: upload.key, uri: '', name: asset.name, mime };
      }
      return request<Memory>(path, 'PUT', {
        ...memory,
        asset,
        expectedUpdatedAt: previous?.updatedAt,
      });
    },
    async remove(memory: Memory) {
      await request('/memories/' + encodeURIComponent(memory.id), 'DELETE', {
        expectedUpdatedAt: memory.updatedAt,
      });
    },
    async attachmentUrl(id: string) {
      return (
        await request<{ url: string }>(
          '/memories/' + encodeURIComponent(id) + '/attachment',
        )
      ).url;
    },
  };
}

export type CloudLibrary = ReturnType<typeof cloudLibrary>;
