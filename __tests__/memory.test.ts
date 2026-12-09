import {
  categorize,
  excerpt,
  retrieve,
  safeUrl,
  validDate,
  type Memory,
} from '../src/memory';

jest.mock('react-native-url-polyfill', () => ({
  URL: jest.requireActual('node:url').URL,
}));

function memory(title: string, body: string): Memory {
  return {
    id: title,
    kind: 'Note',
    title,
    body,
    collection: '',
    favorite: false,
    createdAt: 1,
    updatedAt: 1,
  };
}

test('retrieves and quotes relevant saved evidence', () => {
  const receipt = memory(
    'Refrigerator receipt',
    'Purchase price was 32000 rupees. The warranty expires next October.',
  );
  const trip = memory('Chennai itinerary', 'Meet at the airport at noon.');
  const query = 'How much did I spend on my fridge?';
  expect(retrieve([trip, receipt], query)).toEqual([receipt]);
  expect(excerpt(receipt, query)).toContain('32000 rupees');
  expect(retrieve([receipt, trip], 'unicorn')).toEqual([]);
});

test('validates links and reminder dates before they are saved', () => {
  expect(safeUrl('https://example.com/saved')).toBe(
    'https://example.com/saved',
  );
  expect(safeUrl('data:text/plain,hello')).toBeUndefined();
  expect(safeUrl('https://user:password@example.com')).toBeUndefined();
  expect(validDate('2028-02-29')).toBe(true);
  expect(validDate('2026-02-29')).toBe(false);
  expect(categorize('Laptop purchase invoice', 'File')).toBe('Purchases');
});
