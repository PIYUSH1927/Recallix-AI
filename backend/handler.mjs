import { randomUUID } from 'node:crypto';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  askInput,
  answerMemory,
  refersToPrevious,
  answerImage,
} from './rag.mjs';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});
const s3 = new S3Client({ requestChecksumCalculation: 'WHEN_REQUIRED' });
const table = process.env.MEMORIES_TABLE;
const bucket = process.env.ATTACHMENTS_BUCKET;
const maxUpload = 25 * 1024 * 1024;
const kinds = new Set(['Note', 'Photo', 'File', 'Voice', 'Link', 'Receipt']);

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function response(statusCode, data) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  };
}

function input(event) {
  try {
    const data = JSON.parse(event.body ?? '{}');
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Error();
    return data;
  } catch {
    throw new RequestError(400, 'Invalid request body.');
  }
}

function text(value, max, required = false) {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    (required && !value.trim())
  )
    throw new RequestError(400, 'Invalid memory content.');
  return value.trim();
}

function objKey(owner, id) {
  return `users/${owner}/memories/${id}/`;
}
function key(owner, id) {
  return { owner, id };
}
function publicMemory({ owner: _owner, ...memory }) {
  return memory;
}

async function getMemory(owner, id) {
  return (
    await db.send(
      new GetCommand({
        TableName: table,
        Key: key(owner, id),
        ConsistentRead: true,
      }),
    )
  ).Item;
}

function imageRequest(question) {
  const match = question
    .trim()
    .match(
      /^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:show|give|find|get|open|display|list|send)(?:\s+me)?\s+(?:(?:the|my|a|an|all|latest|last|recent|most recent|uploaded|saved)\s+)*(images?|photos?|pictures?|screenshots?)(?:\s+(?:(?:that\s+)?i\s+(?:uploaded|saved|added|captured)|from my memories|i have uploaded|please))?[.!?]*$/i,
    );
  if (!match) return 0;
  return /s$/i.test(match[1]) ? 6 : 1;
}

function allMemoriesRequest(question) {
  return /^(?:please\s+)?(?:(?:can|could|would) you\s+)?(?:show|give|list|display|get|find)(?:\s+me)?\s+(?:(?:all|the|my|saved)\s+)*(?:memories|memory)(?:\s+(?:i\s+(?:have\s+)?saved|saved|that i saved|please))?[.!?]*$/i.test(
    question.trim(),
  );
}

async function savedMemoryPage(owner, cursor) {
  const page = await db.send(
    new QueryCommand({
      TableName: table,
      KeyConditionExpression: '#owner = :owner',
      ExpressionAttributeNames: { '#owner': 'owner' },
      ExpressionAttributeValues: { ':owner': owner },
      ConsistentRead: true,
      ScanIndexForward: false,
      Limit: 100,
      ...(cursor ? { ExclusiveStartKey: key(owner, cursor) } : {}),
    }),
  );
  const sources = (page.Items || []).map((memory, index) => ({
    number: index + 1,
    id: memory.id,
    title: memory.title,
    excerpt: (memory.body || memory.url || '').slice(0, 500),
    ...(memory.asset?.mime?.startsWith('image/') ? { image: true } : {}),
  }));
  return {
    answer: sources.length
      ? 'Here are your saved memories.'
      : 'You have no saved memories yet.',
    sources,
    listing: true,
    ...(page.LastEvaluatedKey?.id
      ? { nextCursor: page.LastEvaluatedKey.id }
      : {}),
  };
}

function asksAboutImage(question) {
  return (
    /\b(?:image|photo|picture|screenshot)\b/i.test(question) &&
    /\b(?:what|which|where|who|when|how|describe|read|explain|identify|recognize|tell|understand|text|written|content|contains?|there)\b/i.test(
      question,
    )
  );
}

async function savedPhotos(owner, limit) {
  const photos = [];
  let cursor;
  do {
    const page = await db.send(
      new QueryCommand({
        TableName: table,
        KeyConditionExpression: '#owner = :owner',
        FilterExpression: 'begins_with(#asset.#mime, :image)',
        ExpressionAttributeNames: {
          '#owner': 'owner',
          '#asset': 'asset',
          '#mime': 'mime',
        },
        ExpressionAttributeValues: { ':owner': owner, ':image': 'image/' },
        ConsistentRead: true,
        ScanIndexForward: false,
        Limit: 100,
        ...(cursor ? { ExclusiveStartKey: cursor } : {}),
      }),
    );
    photos.push(...(page.Items || []));
    cursor = page.LastEvaluatedKey;
  } while (cursor && photos.length < limit);
  const sources = photos
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit)
    .map((memory, index) => ({
      number: index + 1,
      id: memory.id,
      title: memory.title,
      excerpt: memory.body || '',
      image: true,
    }));
  return {
    answer:
      sources.length === 0
        ? 'You have no saved images yet.'
        : sources.length === 1
        ? 'Here is your most recent saved image.'
        : 'Here are your recent saved images.',
    sources,
  };
}

async function deleteAttachment(asset) {
  if (asset?.key) {
    await s3
      .send(new DeleteObjectCommand({ Bucket: bucket, Key: asset.key }))
      .catch(error => {
        console.error('Attachment cleanup failed', error.name);
      });
  }
}

function mimeType(value) {
  const mime = text(value, 100, true).toLowerCase();
  if (!/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime))
    throw new RequestError(400, 'Invalid attachment type.');
  return mime;
}

async function save(owner, id, data) {
  const current = await getMemory(owner, id);
  if (current?.updatedAt !== data.expectedUpdatedAt)
    throw new RequestError(
      409,
      'This memory changed. Reopen your library and try again.',
    );
  if (!kinds.has(data.kind) || typeof data.favorite !== 'boolean')
    throw new RequestError(400, 'Invalid memory type.');
  const title = text(data.title, 120, true);
  const body = text(data.body, 20000, data.kind === 'Note');
  const collection = text(data.collection, 40);
  let url;
  if (data.kind === 'Link') {
    try {
      const link = new URL(text(data.url, 2048, true));
      if (
        !['https:', 'http:'].includes(link.protocol) ||
        link.username ||
        link.password
      )
        throw new Error();
      url = link.href;
    } catch {
      throw new RequestError(400, 'Enter a valid saved link.');
    }
  }
  let reminder;
  let reminderTime;
  if (data.reminder != null) {
    reminder = text(data.reminder, 10, true);
    const date = new Date(reminder + 'T00:00:00Z');
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(reminder) ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== reminder
    ) {
      throw new RequestError(400, 'Invalid reminder date.');
    }
    reminderTime = data.reminderTime ?? '00:00';
    if (
      typeof reminderTime !== 'string' ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)
    )
      throw new RequestError(400, 'Invalid reminder time.');
  }
  let asset;
  if (data.kind !== 'Note' && data.kind !== 'Link') {
    const attachment = data.asset;
    const prefix = objKey(owner, id);
    if (
      typeof attachment?.key !== 'string' ||
      !attachment.key.startsWith(prefix) ||
      !/^[a-f0-9-]{36}$/.test(attachment.key.slice(prefix.length))
    )
      throw new RequestError(400, 'Invalid attachment.');
    const mime = mimeType(attachment.mime);
    if (attachment.key !== current?.asset?.key) {
      const object = await s3
        .send(new HeadObjectCommand({ Bucket: bucket, Key: attachment.key }))
        .catch(error => {
          if ([403, 404].includes(error.$metadata?.httpStatusCode))
            throw new RequestError(400, 'Upload the attachment before saving.');
          throw error;
        });
      if (
        !object.ContentLength ||
        object.ContentLength > maxUpload ||
        object.ContentType !== mime
      )
        throw new RequestError(400, 'Invalid attachment size or type.');
    }
    asset = {
      key: attachment.key,
      uri: '',
      name: text(attachment.name, 255, true),
      mime,
    };
  }
  const now = Math.max(Date.now(), (current?.updatedAt || 0) + 1);
  const item = {
    owner,
    id,
    kind: data.kind,
    title,
    body,
    collection,
    favorite: data.favorite,
    createdAt: current?.createdAt || now,
    updatedAt: now,
    indexStatus: 'processing',
    url,
    reminder,
    reminderTime,
    asset,
  };
  await db.send(
    new PutCommand({
      TableName: table,
      Item: item,
      ConditionExpression: current
        ? 'updatedAt = :expected'
        : 'attribute_not_exists(id)',
      ...(current
        ? { ExpressionAttributeValues: { ':expected': current.updatedAt } }
        : {}),
    }),
  );
  if (current?.asset?.key && current.asset.key !== asset?.key)
    await deleteAttachment(current.asset);
  return response(200, publicMemory(item));
}

export async function handler(event) {
  try {
    const claims = event.requestContext?.authorizer?.jwt?.claims;
    if (
      claims?.token_use !== 'access' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(claims.sub || '')
    )
      return response(401, { message: 'Sign in to continue.' });
    const owner = claims.sub;
    const id = event.pathParameters?.id;
    if (id && !/^[a-z0-9-]{1,80}$/.test(id))
      return response(400, { message: 'Invalid memory ID.' });
    switch (event.routeKey) {
      case 'POST /ask': {
        const request = askInput(input(event));
        if (!request)
          return response(400, {
            message: 'Enter a question up to 500 characters.',
          });
        if (allMemoriesRequest(request.question))
          return response(200, await savedMemoryPage(owner, request.cursor));
        const photoLimit = imageRequest(request.question);
        if (photoLimit)
          return response(200, await savedPhotos(owner, photoLimit));
        if (!process.env.GENERATION_MODEL)
          return response(503, {
            message:
              'Answers are unavailable until a Bedrock generation model is configured.',
          });
        const explicitImage = asksAboutImage(request.question);
        if (
          explicitImage ||
          (request.sourceIds.length && refersToPrevious(request.question))
        ) {
          let photo;
          for (const sourceId of request.sourceIds) {
            const candidate = await getMemory(owner, sourceId);
            if (candidate?.asset?.mime?.startsWith('image/')) {
              photo = candidate;
              break;
            }
          }
          if (!photo && explicitImage) {
            const latest = await savedPhotos(owner, 1);
            if (latest.sources.length)
              photo = await getMemory(owner, latest.sources[0].id);
            else return response(200, latest);
          }
          if (photo)
            return response(200, await answerImage(owner, request, photo));
        }
        return response(200, await answerMemory(owner, request, getMemory));
      }
      case 'POST /memories/{id}/reindex': {
        const memory = await getMemory(owner, id);
        if (!memory) return response(404, { message: 'Memory not found.' });
        if (
          memory.indexStatus === 'ready' ||
          (memory.indexStatus === 'processing' &&
            memory.updatedAt > Date.now() - 40 * 60 * 1000)
        )
          return response(200, publicMemory(memory));
        const updated = await db.send(
          new UpdateCommand({
            TableName: table,
            Key: key(owner, id),
            ReturnValues: 'ALL_NEW',
            UpdateExpression:
              'SET updatedAt = :revision, indexStatus = :status',
            ConditionExpression: 'updatedAt = :previous',
            ExpressionAttributeValues: {
              ':revision': Math.max(memory.updatedAt + 1, Date.now()),
              ':status': 'processing',
              ':previous': memory.updatedAt,
            },
          }),
        );
        return response(200, publicMemory(updated.Attributes));
      }
      case 'GET /memories/{id}': {
        const memory = await getMemory(owner, id);
        return memory
          ? response(200, publicMemory(memory))
          : response(404, { message: 'Memory not found.' });
      }
      case 'GET /memories': {
        const cursor = event.queryStringParameters?.cursor;
        if (cursor && !/^[a-z0-9-]{1,80}$/.test(cursor))
          return response(400, { message: 'Invalid cursor.' });
        const page = await db.send(
          new QueryCommand({
            TableName: table,
            KeyConditionExpression: '#owner = :owner',
            ExpressionAttributeNames: { '#owner': 'owner' },
            ExpressionAttributeValues: { ':owner': owner },
            ConsistentRead: true,
            Limit: 100,
            ...(cursor ? { ExclusiveStartKey: key(owner, cursor) } : {}),
          }),
        );
        return response(200, {
          items: (page.Items || []).map(publicMemory),
          cursor: page.LastEvaluatedKey?.id,
        });
      }
      case 'PUT /memories/{id}':
        return await save(owner, id, input(event));
      case 'DELETE /memories/{id}': {
        const { expectedUpdatedAt } = input(event);
        const memory = await getMemory(owner, id);
        if (!memory) return response(404, { message: 'Memory not found.' });
        if (memory.updatedAt !== expectedUpdatedAt)
          return response(409, {
            message: 'This memory changed. Reopen your library and try again.',
          });
        await db.send(
          new DeleteCommand({
            TableName: table,
            Key: key(owner, id),
            ConditionExpression: 'updatedAt = :expected',
            ExpressionAttributeValues: { ':expected': expectedUpdatedAt },
          }),
        );
        await deleteAttachment(memory.asset);
        return response(204);
      }
      case 'POST /memories/{id}/attachment': {
        const { size, mime } = input(event);
        if (!Number.isInteger(size) || size < 1 || size > maxUpload)
          return response(400, {
            message: 'Choose an attachment up to 25 MB.',
          });
        const object = objKey(owner, id) + randomUUID();
        const url = await getSignedUrl(
          s3,
          new PutObjectCommand({
            Bucket: bucket,
            Key: object,
            ContentLength: size,
            ContentType: mimeType(mime),
            IfNoneMatch: '*',
          }),
          {
            expiresIn: 300,
            signableHeaders: new Set([
              'content-type',
              'content-length',
              'if-none-match',
            ]),
          },
        );
        return response(200, { url, key: object });
      }
      case 'GET /memories/{id}/attachment': {
        const memory = await getMemory(owner, id);
        if (!memory?.asset?.key)
          return response(404, { message: 'Attachment not found.' });
        const url = await getSignedUrl(
          s3,
          new GetObjectCommand({ Bucket: bucket, Key: memory.asset.key }),
          { expiresIn: 120 },
        );
        return response(200, { url });
      }
      default:
        return response(404, { message: 'Route not found.' });
    }
  } catch (error) {
    if (error instanceof RequestError)
      return response(error.status, { message: error.message });
    if (error.name === 'ConditionalCheckFailedException')
      return response(409, {
        message: 'This memory changed. Reopen your library and try again.',
      });
    console.error('Recallix API error', error.name);
    return response(500, {
      message: 'Could not finish the request. Try again.',
    });
  }
}
