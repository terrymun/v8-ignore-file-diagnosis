/* v8 ignore file -- @preserve */
import { value } from './value';
import type { Foo } from './types';

// CONTROL: same directive, but the first import is a value import that survives
// transform, so the leading comment survives too. This file is correctly excluded.
export const works = (x: number): Foo | string => (x > 0 ? value('a') : 'b');
