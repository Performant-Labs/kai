import { describe, expect, it } from 'vitest';
import { tokenize, type Token } from './tokenize.ts';
import * as tok from './tokenize.ts';

// Reassembly invariant: tokens cut from any text must join back to exactly the original text
// (the foundation of spans rendering).
function expectReassembles(text: string) {
  const tokens: Token[] = tokenize(text);
  expect(tokens.map((t) => t.text).join('')).toBe(text);
  let cursor = 0;
  for (const t of tokens) {
    expect(t.start).toBe(cursor);
    expect(t.end).toBe(t.start + t.text.length);
    cursor = t.end;
  }
  return tokens;
}

describe('tokenize — offset integrity', () => {
  it('reassembles plain English exactly', () => {
    expectReassembles('Hello, world!');
  });

  it('reassembles CJK, emoji and combining marks exactly', () => {
    expectReassembles('你好世界 👨‍👩‍👧 cafe\u0301 test');
  });
});

describe('tokenize — word integrity', () => {
  it('keeps internal apostrophes inside one word token', () => {
    const tokens = tokenize("don't panic");
    const words = tokens.filter((t) => t.kind === 'word').map((t) => t.text);
    expect(words).toContain("don't");
  });

  it('keeps hyphenated compounds inside one word token', () => {
    const tokens = tokenize('a state-of-the-art design');
    const words = tokens.filter((t) => t.kind === 'word').map((t) => t.text);
    expect(words).toContain('state-of-the-art');
  });

  it('keeps combining marks attached to their base', () => {
    const tokens = tokenize('cafe\u0301');
    const words = tokens.filter((t) => t.kind === 'word').map((t) => t.text);
    expect(words).toContain('cafe\u0301');
  });
});

describe('tokenize — CJK', () => {
  it('segments CJK per grapheme cluster', () => {
    const tokens = tokenize('你好世界');
    const words = tokens.filter((t) => t.kind === 'word').map((t) => t.text);
    expect(words).toEqual(['你', '好', '世', '界']);
  });

  it('handles mixed CJK + latin with word tokens on both sides', () => {
    const tokens = tokenize('Hello 世界!');
    const words = tokens.filter((t) => t.kind === 'word').map((t) => t.text);
    expect(words).toEqual(['Hello', '世', '界']);
  });
});

describe('tokenize — kinds', () => {
  it('classifies whitespace, words and punctuation', () => {
    const tokens = tokenize('Hi. ok');
    expect(tokens.map((t) => t.kind)).toEqual(['word', 'punct', 'space', 'word']);
  });

  it('treats an astral emoji cluster as one single token', () => {
    const tokens = tokenize('👨‍👩‍👧 ok');
    expect(tokens[0].text).toBe('👨‍👩‍👧');
    expect(tokens[0].kind).toBe('punct');
  });
});

// Issue #211 (#168 (a), #170 section 2): the one count helper behind the character and word count
// line under each pane. It lives here because it counts on this module's own segmentation rule:
// a character is a grapheme cluster (an emoji, an astral character, a letter with combining marks
// and a ZWJ sequence each count as one), and a word is a token of kind 'word' (so each CJK
// character is one word, and "state-of-the-art" or "don't" is one). One linear pass: a
// 100,000-character document is counted well inside the 1 s typing pause.
describe('countText (#168, #170 section 2)', () => {
  const count = (text: string): { characters: number; words: number } => {
    const f = (tok as Record<string, unknown>).countText;
    expect(typeof f, 'utils/tokenize.ts must export countText()').toBe('function');
    return (f as (t: string) => { characters: number; words: number })(text);
  };

  it('an empty text has no characters and no words', () => {
    expect(count('')).toEqual({ characters: 0, words: 0 });
  });

  it('Latin text: every character (spaces and punctuation included) and every word', () => {
    expect(count('Hello world')).toEqual({ characters: 11, words: 2 });
    expect(count('Hi, there!')).toEqual({ characters: 10, words: 2 });
  });

  it('words follow the tokenizer: hyphenated and apostrophe words are one word each', () => {
    expect(count("state-of-the-art don't").words).toBe(2);
  });

  it('CJK: each Han or kana character is one character and one word', () => {
    expect(count('你好世界')).toEqual({ characters: 4, words: 4 });
    expect(count('こんにちは')).toEqual({ characters: 5, words: 5 });
    expect(count('我爱 Kai')).toEqual({ characters: 6, words: 3 });
  });

  it('emoji and astral characters count as one character each, never as two UTF-16 units', () => {
    expect(count('😀').characters).toBe(1);
    expect(count('𝒳').characters).toBe(1);
    expect(count('🇲🇽').characters).toBe(1);
    expect(count('👨‍👩‍👧').characters).toBe(1);
    expect(count('a😀b').characters).toBe(3);
  });

  it('a letter with combining marks is one character', () => {
    expect(count('e\u0301').characters).toBe(1);
    expect(count('Cafe\u0301 noir')).toEqual({ characters: 9, words: 2 });
  });

  it('line breaks are characters, and a CR LF pair is one (a grapheme cluster)', () => {
    expect(count('a\n\nb')).toEqual({ characters: 4, words: 2 });
    expect(count('a\r\nb').characters).toBe(3);
  });

  it('counts a 100,000-character document in one pass, well inside the 1 s typing pause', () => {
    const latin = 'The quick brown fox, jumps over the lazy dog. '.repeat(2200).slice(0, 100_000);
    const cjk = '我爱北京天安门，今天天气很好。'.repeat(7000).slice(0, 100_000);
    for (const text of [latin, cjk]) {
      const t0 = performance.now();
      const c = count(text);
      const ms = performance.now() - t0;
      expect(c.characters).toBe(100_000);
      expect(ms, `counting 100,000 characters took ${ms.toFixed(0)} ms`).toBeLessThan(1000);
    }
  });
});
