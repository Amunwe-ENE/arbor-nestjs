import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthzClientService } from '../services/authz-client.service';
import { EntityResolver, ENTITY_RESOLVER } from '../interfaces/entity-resolver.interface';
import { PrincipalResolver, PRINCIPAL_RESOLVER } from '../interfaces/principal-resolver.interface';
import { AUTHZ_MODULE_OPTIONS, AuthzModuleOptions } from '../interfaces/module-options.interface';
import { CEDAR_ACTION_KEY } from '../decorators/cedar-action.decorator';
import { CEDAR_RESOURCE_KEY } from '../decorators/cedar-resource.decorator';
import { CEDAR_CONTEXT_KEY } from '../decorators/cedar-context.decorator';
import { SKIP_AUTHZ_KEY } from '../decorators/skip-authz.decorator';

@Injectable()
export class AuthzGuard implements CanActivate {
  private readonly logger = new Logger(AuthzGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly authzClient: AuthzClientService,
    @Inject(ENTITY_RESOLVER)
    private readonly entityResolver: EntityResolver,
    @Inject(PRINCIPAL_RESOLVER)
    private readonly principalResolver: PrincipalResolver,
    @Inject(AUTHZ_MODULE_OPTIONS)
    private readonly options: AuthzModuleOptions,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const req = context.switchToHttp().getRequest();

    // 1. Check for @SkipAuthz
    const skip = this.reflector.get<boolean>(SKIP_AUTHZ_KEY, handler);
    if (skip) return true;

    // 2. Read @CedarAction — if absent, route is not protected
    const action = this.reflector.get<string>(CEDAR_ACTION_KEY, handler);
    if (!action) return true;

    // 3. Read @CedarResource
    const resourceResolver = this.reflector.get<string | ((req: any) => string)>(
      CEDAR_RESOURCE_KEY,
      handler,
    );
    if (!resourceResolver) {
      this.logger.warn(`Route has @CedarAction but no @CedarResource`);
      throw new ForbiddenException('Authorization configuration error');
    }

    // 4. Read @CedarContext
    const contextBuilder = this.reflector.get<((req: any) => Record<string, any>) | undefined>(
      CEDAR_CONTEXT_KEY,
      handler,
    );

    // 5. Resolve principal
    const extractUser = this.options.userExtractor ?? ((r: any) => r.user);
    const user = extractUser(req);
    const principal = this.principalResolver.resolve(user, req);

    // 6. Resolve resource
    const resource =
      typeof resourceResolver === 'function'
        ? resourceResolver(req)
        : resourceResolver;

    // 7. Build context
    const baseContext = { ip: req.ip, method: req.method, path: req.path };
    const extraContext = contextBuilder ? contextBuilder(req) : {};
    const mergedContext = { ...baseContext, ...extraContext };

    // 8. Resolve entities
    const actionStr = `Action::"${action}"`;
    const entities = await this.entityResolver.resolve({
      principal,
      resource,
      action: actionStr,
      context: mergedContext,
      request: req,
    });

    // 9. Call authz server
    try {
      const allowed = await this.authzClient.authorize({
        principal,
        action: actionStr,
        resource,
        context: mergedContext,
        entities,
      });

      if (!allowed) {
        if (this.options.onDeny === 'log') {
          this.logger.warn(
            `Authz denied: ${principal} → ${action} on ${resource} (onDeny=log, allowing)`,
          );
          return true;
        }
        throw new ForbiddenException('Access denied');
      }

      return true;
    } catch (err) {
      if (err instanceof ForbiddenException) throw err;
      this.logger.error('Authorization check failed', err);
      throw new ForbiddenException('Authorization check failed');
    }
  }
}
