import { Injectable, Logger, ForbiddenException, Inject } from '@nestjs/common';
import { TokenVerifierService } from './token-verifier.service';
import {
  AuthzRequest,
  AuthzResponse,
} from '../interfaces/authz-request.interface';
import {
  AUTHZ_MODULE_OPTIONS,
  AuthzModuleOptions,
} from '../interfaces/module-options.interface';

@Injectable()
export class AuthzClientService {
  private readonly logger = new Logger(AuthzClientService.name);

  constructor(
    @Inject(AUTHZ_MODULE_OPTIONS)
    private readonly options: AuthzModuleOptions,
    private readonly tokenVerifier: TokenVerifierService,
  ) {}

  async authorize(request: AuthzRequest): Promise<boolean> {
    const timeout = this.options.timeout ?? 5000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);

    try {
      const response = await fetch(`${this.options.serviceUrl}/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          principal: request.principal,
          action: request.action,
          resource: request.resource,
          context: request.context,
          entities: request.entities,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        this.logger.error(`Authz server returned ${response.status}`);
        throw new ForbiddenException('Authorization service error');
      }

      const data: AuthzResponse = await response.json();
      const verified = await this.tokenVerifier.verify(data.token, request);

      return verified.decision === 'Allow';
    } catch (err: any) {
      if (err instanceof ForbiddenException) throw err;
      if (err.name === 'AbortError') {
        throw new ForbiddenException('Authorization service timeout');
      }
      this.logger.error('Authorization request failed', err);
      throw new ForbiddenException('Authorization service unavailable');
    } finally {
      clearTimeout(timer);
    }
  }
}
