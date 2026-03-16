import { DynamicModule, Module, Provider } from '@nestjs/common';
import {
  AuthzModuleOptions,
  AuthzModuleAsyncOptions,
  AUTHZ_MODULE_OPTIONS,
} from './interfaces/module-options.interface';
import { ENTITY_RESOLVER } from './interfaces/entity-resolver.interface';
import { PRINCIPAL_RESOLVER } from './interfaces/principal-resolver.interface';
import { AuthzClientService } from './services/authz-client.service';
import { JwksCacheService } from './services/jwks-cache.service';
import { TokenVerifierService } from './services/token-verifier.service';
import { NonceCacheService } from './services/nonce-cache.service';
import { AuthzGuard } from './guards/authz.guard';

const CORE_PROVIDERS = [
  JwksCacheService,
  NonceCacheService,
  TokenVerifierService,
  AuthzClientService,
  AuthzGuard,
];

const EXPORTS = [AuthzClientService, AuthzGuard, AUTHZ_MODULE_OPTIONS];

@Module({})
export class AuthzModule {
  static forRoot(options: AuthzModuleOptions): DynamicModule {
    return {
      module: AuthzModule,
      global: true,
      providers: [
        { provide: AUTHZ_MODULE_OPTIONS, useValue: options },
        { provide: ENTITY_RESOLVER, useClass: options.entityResolver },
        { provide: PRINCIPAL_RESOLVER, useClass: options.principalResolver },
        ...CORE_PROVIDERS,
      ],
      exports: EXPORTS,
    };
  }

  static forRootAsync(asyncOptions: AuthzModuleAsyncOptions): DynamicModule {
    return {
      module: AuthzModule,
      global: true,
      imports: asyncOptions.imports ?? [],
      providers: [
        {
          provide: AUTHZ_MODULE_OPTIONS,
          useFactory: asyncOptions.useFactory,
          inject: asyncOptions.inject ?? [],
        },
        {
          provide: ENTITY_RESOLVER,
          useFactory: (opts: AuthzModuleOptions) =>
            new opts.entityResolver(),
          inject: [AUTHZ_MODULE_OPTIONS],
        },
        {
          provide: PRINCIPAL_RESOLVER,
          useFactory: (opts: AuthzModuleOptions) =>
            new opts.principalResolver(),
          inject: [AUTHZ_MODULE_OPTIONS],
        },
        ...CORE_PROVIDERS,
      ],
      exports: EXPORTS,
    };
  }
}
