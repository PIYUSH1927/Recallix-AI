import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';

process.env.MEMORIES_TABLE = 'test-memories';
process.env.ATTACHMENTS_BUCKET = 'test-attachments';
const { handler } = await import('./handler.mjs');

function request(routeKey, owner, extras = {}) {
  return {
    routeKey,
    requestContext: {
      authorizer: { jwt: { claims: { sub: owner, token_use: 'access' } } },
    },
    ...extras,
  };
}

test('does not grant access without an access token from the authorizer', async () => {
  const denied = await handler({ routeKey: 'GET /memories' });
  assert.equal(denied.statusCode, 401);
});

test('scopes library queries and writes to the verified account', async t => {
  t.mock.method(DynamoDBDocumentClient.prototype, 'send', async command => {
    if (command instanceof QueryCommand) {
      assert.equal(command.input.ExpressionAttributeValues[':owner'], 'alice');
      assert.deepEqual(command.input.ExclusiveStartKey, {
        owner: 'alice',
        id: 'last',
      });
      return { Items: [] };
    }
    if (command instanceof GetCommand) {
      assert.deepEqual(command.input.Key, { owner: 'alice', id: 'note' });
      return {};
    }
    assert.ok(command instanceof PutCommand);
    assert.equal(command.input.Item.owner, 'alice');
    return {};
  });
  assert.equal(
    (
      await handler(
        request('GET /memories', 'alice', {
          queryStringParameters: { cursor: 'last', owner: 'bob' },
        }),
      )
    ).statusCode,
    200,
  );
  const saved = await handler(
    request('PUT /memories/{id}', 'alice', {
      pathParameters: { id: 'note' },
      body: JSON.stringify({
        owner: 'bob',
        kind: 'Note',
        title: 'Trip',
        body: 'Train at seven',
        collection: '',
        favorite: false,
      }),
    }),
  );
  assert.equal(saved.statusCode, 200);
  assert.equal(JSON.parse(saved.body).title, 'Trip');
  assert.equal(JSON.parse(saved.body).owner, undefined);
});

test('does not issue a download link for an attachment outside the user partition', async t => {
  t.mock.method(DynamoDBDocumentClient.prototype, 'send', async command => {
    assert.ok(command instanceof GetCommand);
    assert.deepEqual(command.input.Key, { owner: 'alice', id: 'bobs-note' });
    return {};
  });
  const result = await handler(
    request('GET /memories/{id}/attachment', 'alice', {
      pathParameters: { id: 'bobs-note' },
    }),
  );
  assert.equal(result.statusCode, 404);
  assert.equal(JSON.parse(result.body).url, undefined);
});
