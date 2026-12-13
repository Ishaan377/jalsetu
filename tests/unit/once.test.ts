import { expect, test } from 'vitest';
import { once } from '../../src/ui/once.js';

test('once runs the wrapped function only the first time (auto-stop cannot restart recording)', () => {
  let calls = 0;
  const stop = once(() => calls++);
  stop();
  stop();
  stop();
  expect(calls).toBe(1);
});
