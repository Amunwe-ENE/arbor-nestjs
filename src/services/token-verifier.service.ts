import { Injectable, ForbiddenException, Logger } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { JwksCacheService } from './jwks-cache.service';
import { NonceCacheService } from './nonce-cache.service';
import { AuthzRequest, VerifiedDecision } from '../interfaces/authz-request.interface';
import { hashContext } from '../utils/context-hash.util';
import { hashEntities } from '../utils/entity-hash.util';

@Injectable()
export class TokenVerifierService {
  private readonly logger = new Logger(TokenVerifierService.name);

  constructor(
    private readonly jwksCache: JwksCacheService,
    private readonly nonceCache: NonceCacheService,
  ) {}

  async verify(
    token: string,
    originalRequest: AuthzRequest,
  ): Promise<VerifiedDecision> {
    // 1. Decode header to get kid
    const decoded = jwt.decode(token, { complete: true });
    if (!decoded || typeof decoded === 'string') {
      throw new ForbiddenException('Invalid token format');
    }
    const kid = decoded.header.kid;
    if (!kid) {
      throw new ForbiddenException('Token missing kid');
    }

    // 2. Look up public key by kid
    let publicKey = this.jwksCache.getKey(kid);
    if (!publicKey) {
      await this.jwksCache.forceRefresh();
      publicKey = this.jwksCache.getKey(kid);
      if (!publicKey) {
        throw new ForbiddenException('Unknown signing key');
      }
    }

    // 3. Verify RS256 signature + expiry
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    let payload: any;
    try {
      payload = jwt.verify(token, publicKeyPem, { algorithms: ['RS256'] });
    } catch (err: any) {
      if (err.name === 'TokenExpiredError') {
        throw new ForbiddenException('Authorization decision expired');
      }
      throw new ForbiddenException(`Token verification failed: ${err.message}`);
    }

    // 4. Check nonce (replay prevention)
    if (this.nonceCache.has(payload.jti)) {
      throw new ForbiddenException('Replayed authorization decision');
    }
    this.nonceCache.add(payload.jti, payload.exp);

    // 5. Verify request binding
    if (payload.pri !== originalRequest.principal) {
      throw new ForbiddenException('Principal mismatch');
    }
    if (payload.act !== originalRequest.action) {
      throw new ForbiddenException('Action mismatch');
    }
    if (payload.res !== originalRequest.resource) {
      throw new ForbiddenException('Resource mismatch');
    }

    // 6. Verify context hash
    const expectedContextHash = hashContext(originalRequest.context);
    if (payload.chash !== expectedContextHash) {
      throw new ForbiddenException('Context tampered');
    }

    // 7. Verify entity hash
    const expectedEntityHash = hashEntities(originalRequest.entities);
    if (payload.ehash !== expectedEntityHash) {
      throw new ForbiddenException('Entities tampered');
    }

    return { decision: payload.dec };
  }
}
