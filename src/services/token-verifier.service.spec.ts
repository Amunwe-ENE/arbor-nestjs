import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { ForbiddenException } from '@nestjs/common';
import { TokenVerifierService } from './token-verifier.service';
import { NonceCacheService } from './nonce-cache.service';
import { hashContext } from '../utils/context-hash.util';
import { hashEntities } from '../utils/entity-hash.util';

describe('TokenVerifierService', () => {
  let verifier: TokenVerifierService;
  let nonceCache: NonceCacheService;
  let keyPair: { privateKey: crypto.KeyObject; publicKey: crypto.KeyObject };
  let privatePem: string;

  const request = {
    principal: 'User::"alice"',
    action: 'Action::"view"',
    resource: 'Doc::"doc1"',
    context: { ip: '127.0.0.1' },
    entities: [
      { uid: { type: 'User', id: 'alice' }, attrs: {}, parents: [] },
    ],
  };

  function signToken(overrides: Record<string, any> = {}, opts: jwt.SignOptions = {}) {
    const payload = {
      dec: 'Allow',
      pri: request.principal,
      act: request.action,
      res: request.resource,
      chash: hashContext(request.context),
      ehash: hashEntities(request.entities),
      jti: crypto.randomUUID(),
      ...overrides,
    };
    return jwt.sign(payload, privatePem, {
      algorithm: 'RS256',
      expiresIn: 60,
      keyid: 'test-key',
      ...opts,
    });
  }

  beforeEach(() => {
    keyPair = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    privatePem = keyPair.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;

    nonceCache = new NonceCacheService();

    const mockJwksCache = {
      getKey: (kid: string) => kid === 'test-key' ? keyPair.publicKey : null,
      forceRefresh: jest.fn().mockResolvedValue(undefined),
    };

    verifier = new TokenVerifierService(mockJwksCache as any, nonceCache);
  });

  afterEach(() => {
    nonceCache.onModuleDestroy();
  });

  it('verifies a valid token', async () => {
    const token = signToken();
    const result = await verifier.verify(token, request);
    expect(result).toEqual({ decision: 'Allow' });
  });

  it('rejects expired token', async () => {
    const token = signToken({}, { expiresIn: -1 });
    await expect(verifier.verify(token, request)).rejects.toThrow(ForbiddenException);
  });

  it('rejects replayed token (same jti)', async () => {
    const token = signToken({ jti: 'fixed-jti' });
    await verifier.verify(token, request);
    await expect(verifier.verify(token, request)).rejects.toThrow('Replayed');
  });

  it('rejects principal mismatch', async () => {
    const token = signToken({ pri: 'User::"bob"' });
    await expect(verifier.verify(token, request)).rejects.toThrow('Principal mismatch');
  });

  it('rejects action mismatch', async () => {
    const token = signToken({ act: 'Action::"delete"' });
    await expect(verifier.verify(token, request)).rejects.toThrow('Action mismatch');
  });

  it('rejects resource mismatch', async () => {
    const token = signToken({ res: 'Doc::"other"' });
    await expect(verifier.verify(token, request)).rejects.toThrow('Resource mismatch');
  });

  it('rejects tampered context', async () => {
    const token = signToken({ chash: 'sha256:0000000000000000000000000000000000000000000000000000000000000000' });
    await expect(verifier.verify(token, request)).rejects.toThrow('Context tampered');
  });

  it('rejects tampered entities', async () => {
    const token = signToken({ ehash: 'sha256:0000000000000000000000000000000000000000000000000000000000000000' });
    await expect(verifier.verify(token, request)).rejects.toThrow('Entities tampered');
  });

  it('rejects unknown signing key', async () => {
    const otherKey = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const otherPem = otherKey.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
    const token = jwt.sign({ dec: 'Allow' }, otherPem, {
      algorithm: 'RS256',
      keyid: 'unknown-key',
    });
    await expect(verifier.verify(token, request)).rejects.toThrow('Unknown signing key');
  });
});
