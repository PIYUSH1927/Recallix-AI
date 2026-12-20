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
import { askInput, answerMemory } from './rag.mjs';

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
        if (!process.env.GENERATION_MODEL)
          return response(503, {
            message:
              'Answers are unavailable until a Bedrock generation model is configured.',
          });
        return response(200, await answerMemory(owner, request, getMemory));
      }
      case 'POST /memories/{id}/reindex': {
        const memory = await getMemory(owner, id);
        if (!memory) return response(404, { message: 'Memory not found.' });
        if (
          memory.indexStatus === 'ready' ||
          memory.indexStatus === 'limited' ||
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
