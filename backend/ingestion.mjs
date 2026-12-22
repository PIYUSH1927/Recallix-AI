import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { unmarshall } from '@aws-sdk/util-dynamodb';
import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { SQSClient, SendMessageCommand } from '@aws-sdk/client-sqs';
import {
  TextractClient,
  StartDocumentTextDetectionCommand,
  GetDocumentTextDetectionCommand,
} from '@aws-sdk/client-textract';
import {
  TranscribeClient,
  StartTranscriptionJobCommand,
  GetTranscriptionJobCommand,
} from '@aws-sdk/client-transcribe';
import { indexMemory, deleteRevision, revisionKey } from './rag.mjs';

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3 = new S3Client({});
const sqs = new SQSClient({});
const textract = new TextractClient({});
const transcribe = new TranscribeClient({});
const table = process.env.MEMORIES_TABLE;
const bucket = process.env.ATTACHMENTS_BUCKET;
const maxText = 35000;

function ref(memory) {
  const { owner, id, updatedAt } = memory;
  return { owner, id, updatedAt };
}

async function enqueue(message, delay = 0) {
  await sqs.send(
    new SendMessageCommand({
      QueueUrl: process.env.INDEX_QUEUE_URL,
      MessageBody: JSON.stringify(message),
      DelaySeconds: delay,
    }),
  );
}

export async function stream(event) {
  for (const { dynamodb } of event.Records) {
    const before = dynamodb.OldImage && unmarshall(dynamodb.OldImage);
    const after = dynamodb.NewImage && unmarshall(dynamodb.NewImage);
    if (before?.updatedAt === after?.updatedAt) continue;
    if (before) await enqueue({ action: 'delete', memory: ref(before) });
    if (after?.indexStatus === 'processing')
      await enqueue({ action: 'index', memory: ref(after) });
  }
}

async function current({ owner, id }) {
  return (
    await db.send(
      new GetCommand({
        TableName: table,
        Key: { owner, id },
        ConsistentRead: true,
      }),
    )
  ).Item;
}

async function status({ owner, id, updatedAt }, value) {
  try {
    await db.send(
      new UpdateCommand({
        TableName: table,
        Key: { owner, id },
        UpdateExpression: 'SET indexStatus = :status',
        ConditionExpression:
          'updatedAt = :revision AND indexStatus = :processing',
        ExpressionAttributeValues: {
          ':status': value,
          ':revision': updatedAt,
          ':processing': 'processing',
        },
      }),
    );
    return true;
  } catch (error) {
    if (error.name !== 'ConditionalCheckFailedException') throw error;
    return false;
  }
}

function attachmentKind({ mime = '', name = '' }) {
  const extension = name.toLowerCase().split('.').pop();
  if (/^text\//.test(mime) || ['txt', 'md', 'csv', 'json'].includes(extension))
    return { kind: 'text' };
  if (
    /^(?:image\/(?:jpeg|png|tiff)|application\/pdf)$/.test(mime) ||
    ['jpg', 'jpeg', 'png', 'tiff', 'tif', 'pdf'].includes(extension)
  )
    return { kind: 'ocr' };
  const formats = ['mp3', 'mp4', 'wav', 'flac', 'ogg', 'amr', 'webm', 'm4a'];
  const mimeFormats = {
    'audio/mpeg': 'mp3',
    'audio/mp4': 'mp4',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/aac': 'mp4',
    'audio/flac': 'flac',
    'audio/ogg': 'ogg',
    'audio/webm': 'webm',
    'audio/amr': 'amr',
  };
  const format = formats.includes(extension) ? extension : mimeFormats[mime];
  return format
    ? { kind: 'audio', format: format === 'm4a' ? 'mp4' : format }
    : { kind: 'unsupported' };
}

async function startExtraction(memory, attachment) {
  const revision = revisionKey(memory);
  if (attachment.kind === 'ocr') {
    const result = await textract.send(
      new StartDocumentTextDetectionCommand({
        DocumentLocation: {
          S3Object: { Bucket: bucket, Name: memory.asset.key },
        },
        ClientRequestToken: revision,
      }),
    );
    if (!result.JobId) throw new Error('MissingTextractJob');
    return result.JobId;
  }
  const job = 'recallix-' + revision;
  try {
    await transcribe.send(
      new StartTranscriptionJobCommand({
        TranscriptionJobName: job,
        IdentifyLanguage: true,
        MediaFormat: attachment.format,
        Media: { MediaFileUri: 's3://' + bucket + '/' + memory.asset.key },
        OutputBucketName: bucket,
        OutputKey: 'ai-transcripts/' + job + '.json',
      }),
    );
  } catch (error) {
    if (error.name !== 'ConflictException') throw error;
  }
  return job;
}

async function readOcr(job) {
  const lines = [];
  let next;
  let length = 0;
  do {
    const response = await textract.send(
      new GetDocumentTextDetectionCommand({
        JobId: job,
        NextToken: next,
        MaxResults: 1000,
      }),
    );
    if (response.JobStatus === 'IN_PROGRESS') return undefined;
    if (!['SUCCEEDED', 'PARTIAL_SUCCESS'].includes(response.JobStatus))
      return { text: '', limited: true };
    for (const block of response.Blocks || []) {
      if (block.BlockType === 'LINE' && block.Text) {
        const line =
          (block.Page ? 'Page ' + block.Page + ': ' : '') + block.Text;
        lines.push(line);
        length += line.length;
        if (length >= maxText) break;
      }
    }
    next = response.NextToken;
    if (!next || length >= maxText)
      return {
        text: lines.join('\n').slice(0, maxText),
        limited: response.JobStatus === 'PARTIAL_SUCCESS',
      };
  } while (next);
}

async function readTranscript(job) {
  const response = await transcribe.send(
    new GetTranscriptionJobCommand({ TranscriptionJobName: job }),
  );
  const state = response.TranscriptionJob?.TranscriptionJobStatus;
  if (state === 'QUEUED' || state === 'IN_PROGRESS') return undefined;
  if (state !== 'COMPLETED') return { text: '', limited: true };
  const key = 'ai-transcripts/' + job + '.json';
  const object = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: key }),
  );
  const data = JSON.parse(await object.Body.transformToString());
  return {
    text: (data.results?.transcripts || [])
      .map(part => part.transcript)
      .join('\n')
      .slice(0, maxText),
    artifact: key,
  };
}

async function processMessage(message) {
  if (message.action === 'delete') {
    await deleteRevision(message.memory);
    return;
  }
  const memory = await current(message.memory);
  if (
    !memory ||
    memory.updatedAt !== message.memory.updatedAt ||
    memory.indexStatus !== 'processing'
  )
    return;
  let extracted = { text: '' };
  if (memory.asset) {
    try {
      const attachment = attachmentKind(memory.asset);
      if (attachment.kind === 'text') {
        const object = await s3.send(
          new GetObjectCommand({
            Bucket: bucket,
            Key: memory.asset.key,
            Range: 'bytes=0-139999',
          }),
        );
        extracted.text = (await object.Body.transformToString()).slice(
          0,
          maxText,
        );
      } else if (attachment.kind === 'unsupported') {
        extracted.limited = true;
      } else if (!message.job) {
        const job = await startExtraction(memory, attachment);
        await enqueue({ ...message, job, polls: 0 }, 25);
        return;
      } else {
        const ready = await (attachment.kind === 'ocr'
          ? readOcr(message.job)
          : readTranscript(message.job));
        if (!ready && (message.polls || 0) < 70) {
          await enqueue({ ...message, polls: (message.polls || 0) + 1 }, 30);
          return;
        }
        extracted = ready || { text: '', limited: true };
      }
    } catch (error) {
      if (
        ![
          'AccessDeniedException',
          'AccessDenied',
          'UnauthorizedOperation',
          'UnsupportedDocumentException',
          'BadDocumentException',
          'DocumentTooLargeException',
          'BadRequestException',
          'InvalidS3ObjectException',
        ].includes(error.name) &&
        ![401, 403].includes(error.$metadata?.httpStatusCode)
      )
        throw error;
      console.warn(
        'Attachment extraction unavailable; indexing saved metadata',
        error.name,
      );
      extracted = { text: '', limited: true };
    }
  }
  await indexMemory(memory, extracted.text);
  if (!(await status(memory, extracted.limited ? 'limited' : 'ready'))) {
    const latest = await current(memory);
    if (!latest || latest.updatedAt !== memory.updatedAt)
      await deleteRevision(memory);
  }
  if (extracted.artifact)
    await s3.send(
      new DeleteObjectCommand({ Bucket: bucket, Key: extracted.artifact }),
    );
}

export async function worker(event) {
  const batchItemFailures = [];
  for (const record of event.Records) {
    let message;
    try {
      message = JSON.parse(record.body);
      await processMessage(message);
    } catch (error) {
      console.error('Recallix indexing job failed', error.name);
      if (
        message?.action === 'index' &&
        Number(record.attributes.ApproximateReceiveCount) >= 4
      ) {
        await status(message.memory, 'failed').catch(() => undefined);
      }
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}
