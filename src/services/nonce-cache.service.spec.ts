import { NonceCacheService } from './nonce-cache.service';

describe('NonceCacheService', () => {
  let cache: NonceCacheService;

  beforeEach(() => {
    cache = new NonceCacheService();
  });

  afterEach(() => {
    cache.onModuleDestroy();
  });

  it('returns false for unseen nonce', () => {
    expect(cache.has('nonce-1')).toBe(false);
  });

  it('returns true for seen nonce within expiry', () => {
    const futureExp = Math.floor(Date.now() / 1000) + 60;
    cache.add('nonce-1', futureExp);
    expect(cache.has('nonce-1')).toBe(true);
  });

  it('returns false for expired nonce', () => {
    const pastExp = Math.floor(Date.now() / 1000) - 10;
    cache.add('nonce-1', pastExp);
    expect(cache.has('nonce-1')).toBe(false);
  });

  it('tracks multiple nonces independently', () => {
    const futureExp = Math.floor(Date.now() / 1000) + 60;
    cache.add('a', futureExp);
    cache.add('b', futureExp);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('b')).toBe(true);
    expect(cache.has('c')).toBe(false);
  });
});
