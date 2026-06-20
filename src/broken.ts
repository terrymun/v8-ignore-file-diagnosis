/* v8 ignore file -- @preserve */
import type { Foo } from './types';
import { value } from './value';

// BUG: the directive above sits on a type-only import, which oxc elides during
// transform — taking the comment with it. This file is STILL counted in coverage.
export const broken = (x: number): Foo | string => (x > 0 ? value('a') : 'b');
