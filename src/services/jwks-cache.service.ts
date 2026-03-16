import { Injectable, Logger, OnModuleInit, OnModuleDestroy, Inject } from '@nestjs/common';
import * as crypto from 'crypto';
import {
  AUTHZ_MODULE_OPTIONS,
  AuthzModuleOptions,
} from '../interfaces/module-options.interface';

@Injectable()
export class JwksCacheService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JwksCacheService.name);
  private keys: Map<string, crypto.KeyObject> = new Map();
  private refreshTimer: ReturnType<typeof setInterval>;

  constructor(
    @Inject(AUTHZ_MODULE_OPTIONS)
    private readonly options: AuthzModuleOptions,
  ) {}

  async onModuleInit() {
    await this.refresh();
    const interval = this.options.jwksRefreshInterval ?? 3_600_000;
    this.refreshTimer = setInterval(() => this.refresh(), interval);
  }

  onModuleDestroy() {
    clearInterval(this.refreshTimer);
  }

  async refresh(): Promise<void> {
    try {
      const url = `${this.options.serviceUrl}/.well-known/jwks.json`;
      const response = await fetch(url);
      if (!response.ok) {
        this.logger.error(`JWKS fetch failed: ${response.status}`);
        return;
      }
      const jwks = await response.json();
      this.keys.clear();
      for (const key of jwks.keys) {
        const publicKey = crypto.createPublicKey({ format: 'jwk', key });
        this.keys.set(key.kid, publicKey);
      }
      this.logger.log(`JWKS refreshed: ${this.keys.size} key(s) cached`);
    } catch (err) {
      this.logger.error('JWKS refresh failed', err);
    }
  }

  async forceRefresh(): Promise<void> {
    await this.refresh();
  }

  getKey(kid: string): crypto.KeyObject | null {
    return this.keys.get(kid) ?? null;
  }
}
