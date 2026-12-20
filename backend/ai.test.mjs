import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import {
  S3VectorsClient,
  QueryVectorsCommand,
  PutVectorsCommand,
} from '@aws-sdk/client-s3vectors';
import {
  DynamoDBDocumentClient,
  GetCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { SQSClient } from '@aws-sdk/client-sqs';
import {
  TextractClient,
  GetDocumentTextDetectionCommand,
} from '@aws-sdk/client-textract';
import {
  TranscribeClient,
  GetTranscriptionJobCommand,
} from '@aws-sdk/client-transcribe';
import { S3Client, GetObjectCommand } from '@aws-sdk/client-s3';
import { marshall } from '@aws-sdk/util-dynamodb';

process.env.AWS_REGION = 'us-east-1';
process.env.GENERATION_MODEL = 'test-model';
process.env.VECTOR_INDEX_ARN = 'test-index';
process.env.MEMORIES_TABLE = 'test-table';
process.env.ATTACHMENTS_BUCKET = 'test-bucket';
const { answerMemory, askInput, revisionKey } = await import('./rag.mjs');
const { stream, worker } = await import('./ingestion.mjs');
const memory = {
  owner: 'alice',
  id: 'receipt',
  updatedAt: 2,
  title: 'Receipt',
  body: '',
  indexStatus: 'processing',
};
const vector = Array(256).fill(0.1);
const embedded = { body: Buffer.from(JSON.stringify({ embedding: vector })) };

test('stream dispatches edits and deletions without reindexing status updates', async t => {
  const jobs = [];
  t.mock.method(SQSClient.prototype, 'send', async command =>
    jobs.push(JSON.parse(command.input.MessageBody)),
  );
  await stream({
    Records: [
      { dynamodb: { NewImage: marshall(memory) } },
      {
        dynamodb: {
          OldImage: marshall(memory),
          NewImage: marshall({ ...memory, indexStatus: 'ready' }),
        },
      },
      { dynamodb: { OldImage: marshall(memory) } },
    ],
  });
  assert.deepEqual(
    jobs.map(job => job.action),
    ['index', 'delete'],
  );
});

for (const [mime, job, expected] of [
  ['application/pdf', 'ocr-job', 'Page 2: Paid 250'],
  ['audio/mp4', 'audio-job', 'Meeting at five'],
]) {
  test(
    'indexes completed ' +
      mime +
      ' extraction with owner and revision metadata',
    async t => {
      const saved = {
        ...memory,
        asset: {
          mime,
          name: 'upload',
          key: 'users/alice/memories/receipt/blob',
        },
      };
      t.mock.method(DynamoDBDocumentClient.prototype, 'send', async command => {
        if (command instanceof GetCommand) return { Item: saved };
        assert.ok(command instanceof UpdateCommand);
        assert.equal(
          command.input.ExpressionAttributeValues[':status'],
          'ready',
        );
        return {};
      });
      t.mock.method(TextractClient.prototype, 'send', async command => {
        assert.ok(command instanceof GetDocumentTextDetectionCommand);
        return {
          JobStatus: 'SUCCEEDED',
          Blocks: [{ BlockType: 'LINE', Text: 'Paid 250', Page: 2 }],
        };
      });
      t.mock.method(TranscribeClient.prototype, 'send', async command => {
        assert.ok(command instanceof GetTranscriptionJobCommand);
        return { TranscriptionJob: { TranscriptionJobStatus: 'COMPLETED' } };
      });
      t.mock.method(S3Client.prototype, 'send', async command =>
        command instanceof GetObjectCommand
          ? {
              Body: {
                transformToString: async () =>
                  JSON.stringify({
                    results: {
                      transcripts: [{ transcript: 'Meeting at five' }],
                    },
                  }),
              },
            }
          : {},
      );
      t.mock.method(
        BedrockRuntimeClient.prototype,
        'send',
        async () => embedded,
      );
      const put = t.mock.method(
        S3VectorsClient.prototype,
        'send',
        async command => {
          assert.ok(command instanceof PutVectorsCommand);
          const [entry] = command.input.vectors;
          assert.equal(entry.metadata.owner, 'alice');
          assert.equal(entry.metadata.revision, revisionKey(saved));
          assert.match(entry.metadata.excerpt, new RegExp(expected));
          return {};
        },
      );
      const result = await worker({
        Records: [
          {
            messageId: 'one',
            attributes: { ApproximateReceiveCount: '1' },
            body: JSON.stringify({
              action: 'index',
              job,
              memory: { owner: 'alice', id: 'receipt', updatedAt: 2 },
            }),
          },
        ],
      });
      assert.deepEqual(result.batchItemFailures, []);
      assert.equal(put.mock.callCount(), 1);
    },
  );
}

test('Ask filters by owner, drops stale or foreign results and returns verified citations', async t => {
  const current = { ...memory, indexStatus: 'ready' };
  t.mock.method(S3VectorsClient.prototype, 'send', async command => {
    assert.ok(command instanceof QueryVectorsCommand);
    assert.deepEqual(command.input.filter, { owner: { $eq: 'alice' } });
    return {
      vectors: [
        {
          metadata: {
            owner: 'bob',
            memoryId: 'hidden',
            revision: revisionKey(current),
            excerpt: 'foreign',
          },
        },
        {
          metadata: {
            owner: 'alice',
            memoryId: 'receipt',
            revision: 'old',
            excerpt: 'stale',
          },
        },
        {
          metadata: {
            owner: 'alice',
            memoryId: 'receipt',
            revision: revisionKey(current),
            excerpt: 'Paid 250',
          },
        },
      ],
    };
  });
  t.mock.method(BedrockRuntimeClient.prototype, 'send', async command => {
    if (command instanceof InvokeModelCommand) return embedded;
    const prompt = JSON.parse(command.input.messages[0].content[0].text);
    assert.deepEqual(
      prompt.evidence.map(source => source.excerpt),
      ['Paid 250'],
    );
    assert.deepEqual(prompt.previousQuestions, ['My receipt']);
    return {
      output: {
        message: {
          content: [
            {
              text: JSON.stringify({
                answer: 'You paid 250. [1]',
                citations: [1],
              }),
            },
          ],
        },
      },
    };
  });
  const input = askInput({
    question: 'How much was it?',
    history: [{ question: 'My receipt' }],
  });
  const answer = await answerMemory('alice', input, async (owner, id) => {
    assert.equal(owner, 'alice');
    assert.equal(id, 'receipt');
    return current;
  });
  assert.equal(answer.sources[0].id, 'receipt');
  assert.equal(answer.answer, 'You paid 250. [1]');
});
