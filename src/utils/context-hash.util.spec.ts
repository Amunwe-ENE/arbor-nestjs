import { hashContext, canonicalize, sha256 } from './context-hash.util';

describe('context-hash', () => {
  describe('canonicalize', () => {
    it('sorts object keys alphabetically', () => {
      const result = canonicalize({ z: 1, a: 2, m: 3 });
      expect(result).toBe('{"a":2,"m":3,"z":1}');
    });

    it('sorts nested object keys', () => {
      const result = canonicalize({ b: { z: 1, a: 2 }, a: 1 });
      expect(result).toBe('{"a":1,"b":{"a":2,"z":1}}');
    });

    it('preserves array order', () => {
      const result = canonicalize({ items: [3, 1, 2] });
      expect(result).toBe('{"items":[3,1,2]}');
    });

    it('produces same output regardless of insertion order', () => {
      const a = canonicalize({ foo: 'bar', baz: 'qux' });
      const b = canonicalize({ baz: 'qux', foo: 'bar' });
      expect(a).toBe(b);
    });
  });

  describe('sha256', () => {
    it('returns sha256: prefixed hex string', () => {
      const result = sha256('hello');
      expect(result).toMatch(/^sha256:[a-f0-9]{64}$/);
    });

    it('is deterministic', () => {
      expect(sha256('test')).toBe(sha256('test'));
    });
  });

  describe('hashContext', () => {
    it('produces deterministic hash regardless of key order', () => {
      const h1 = hashContext({ action: 'view', ip: '127.0.0.1' });
      const h2 = hashContext({ ip: '127.0.0.1', action: 'view' });
      expect(h1).toBe(h2);
    });

    it('produces different hash for different content', () => {
      const h1 = hashContext({ ip: '127.0.0.1' });
      const h2 = hashContext({ ip: '10.0.0.1' });
      expect(h1).not.toBe(h2);
    });

    it('handles empty context', () => {
      const result = hashContext({});
      expect(result).toMatch(/^sha256:/);
    });
  });
});
