import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';

@Injectable()
export class NonceCacheService implements OnModuleInit, OnModuleDestroy {
  private seen: Map<string, number> = new Map();
  private pruneInterval: ReturnType<typeof setInterval>;

  onModuleInit() {
    this.pruneInterval = setInterval(() => this.prune(), 30_000);
  }

  onModuleDestroy() {
    clearInterval(this.pruneInterval);
  }

  has(jti: string): boolean {
    const expiry = this.seen.get(jti);
    if (expiry === undefined) return false;
    if (Date.now() / 1000 > expiry) {
      this.seen.delete(jti);
      return false;
    }
    return true;
  }

  add(jti: string, exp: number): void {
    this.seen.set(jti, exp);
  }

  private prune(): void {
    const now = Date.now() / 1000;
    for (const [jti, exp] of this.seen) {
      if (now > exp) this.seen.delete(jti);
    }
  }
}
