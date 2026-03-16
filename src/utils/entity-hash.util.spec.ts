import { hashEntities } from './entity-hash.util';

describe('hashEntities', () => {
  it('produces a sha256 prefixed hash', () => {
    const result = hashEntities([
      { uid: { type: 'User', id: 'alice' }, attrs: {}, parents: [] },
    ]);
    expect(result).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('is deterministic for same input', () => {
    const entities = [
      { uid: { type: 'User', id: 'alice' }, attrs: { role: 'admin' }, parents: [] },
    ];
    expect(hashEntities(entities)).toBe(hashEntities(entities));
  });

  it('differs for different entities', () => {
    const e1 = [{ uid: { type: 'User', id: 'alice' }, attrs: {}, parents: [] }];
    const e2 = [{ uid: { type: 'User', id: 'bob' }, attrs: {}, parents: [] }];
    expect(hashEntities(e1)).not.toBe(hashEntities(e2));
  });

  it('handles empty array', () => {
    const result = hashEntities([]);
    expect(result).toMatch(/^sha256:/);
  });
});
