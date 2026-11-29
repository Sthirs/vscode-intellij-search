import { describe, expect, it } from 'vitest';
import { parseJsonc } from '../../src/core/jsonc';

describe('parseJsonc', () => {
  it('strips comments and trailing commas but not inside strings', () => {
    const text = `{
      // line comment
      "a": "http://x // not a comment", /* block */
      "b": [1, 2, ],
      "c": "quote \\" , }",
    }`;
    expect(parseJsonc(text)).toEqual({ a: 'http://x // not a comment', b: [1, 2], c: 'quote " , }' });
  });
});
