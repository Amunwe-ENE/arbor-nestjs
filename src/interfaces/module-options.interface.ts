import { Type } from '@nestjs/common';
import { ModuleMetadata } from '@nestjs/common/interfaces';
import { EntityResolver } from './entity-resolver.interface';
import { PrincipalResolver } from './principal-resolver.interface';

export interface AuthzModuleOptions {
  serviceUrl: string;
  entityResolver: Type<EntityResolver>;
  principalResolver: Type<PrincipalResolver>;
  userExtractor?: (req: any) => any;  // default: (req) => req.user
  jwksRefreshInterval?: number;  // ms, default 3600000 (1 hour)
  timeout?: number;              // HTTP timeout ms, default 5000
  onDeny?: 'throw' | 'log';     // default 'throw'
}

export interface AuthzModuleAsyncOptions extends Pick<ModuleMetadata, 'imports'> {
  useFactory: (...args: any[]) => AuthzModuleOptions | Promise<AuthzModuleOptions>;
  inject?: any[];
}

export const AUTHZ_MODULE_OPTIONS = Symbol('AUTHZ_MODULE_OPTIONS');
