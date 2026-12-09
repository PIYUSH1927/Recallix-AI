import { answerTurn } from '../src/conversation';
import type { Memory } from '../src/memory';

jest.mock('react-native-url-polyfill', () => ({
  URL: jest.requireActual('node:url').URL,
}));

const records: Memory[] = [
  {
    id: 'fridge',
    title: 'Refrigerator receipt',
    body: 'Purchase price was 32000 rupees. Warranty expires in October.',
    kind: 'Receipt',
    collection: 'Purchases',
    favorite: false,
    createdAt: 2,
    updatedAt: 2,
  },
  {
    id: 'laptop',
    title: 'Laptop warranty',
    body: 'Warranty expires in June.',
    kind: 'File',
    collection: 'Purchases',
    favorite: false,
    createdAt: 1,
    updatedAt: 1,
  },
];

test('keeps a follow-up on the cited memory across multiple turns', () => {
  const first = answerTurn(records, [], 'Where is my fridge receipt?');
  const second = answerTurn(records, [first], 'How much did it cost?');
  const third = answerTurn(
    records,
    [first, second],
    'And what about the warranty?',
  );
  expect(first.ids).toEqual(['fridge']);
  expect(second.ids).toEqual(['fridge']);
  expect(third.ids).toEqual(['fridge']);
  expect(
    answerTurn(
      records,
      [first, second, third],
      'What about the laptop warranty?',
    ).ids[0],
  ).toBe('laptop');
});
