import { expect, test } from 'vitest';
import { broken } from './broken';
import { works } from './works';

test('both run', () => {
  expect(broken(1)).toBe('A');
  expect(works(1)).toBe('A');
});
