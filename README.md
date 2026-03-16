# @arbor-authz/nestjs

NestJS client module for the [Arbor](https://github.com/Amunwe-ENE/arbor-server) Cedar authorization platform.

Provides a guard, decorators, and services that integrate Cedar authorization into any NestJS application. Your app resolves entities from its own database; Arbor evaluates Cedar policies and returns cryptographically signed decisions.

## Table of Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [Core Concepts](#core-concepts)
- [Configuration](#configuration)
- [Decorators](#decorators)
- [Resolvers](#resolvers)
- [Examples](#examples)
  - [E-commerce](#example-e-commerce-platform)
  - [Multi-tenant SaaS](#example-multi-tenant-saas)
  - [Role hierarchy](#example-role-based-hierarchy)
  - [Feature flags](#example-feature-flags-via-context)
  - [Custom user extraction](#example-custom-user-extraction)
  - [Audit-only mode](#example-audit-only-mode-ondeny-log)
  - [Manual authorization](#example-manual-authorization-without-guard)
  - [Microservices](#example-microservice--grpc)
- [API Reference](#api-reference)
- [Security Model](#security-model)
- [Troubleshooting](#troubleshooting)

## Installation

```bash
npm install @arbor-authz/nestjs
```

**Peer dependencies** (install if not already present):

```bash
npm install @nestjs/common @nestjs/core reflect-metadata rxjs
```

Compatible with NestJS 10 and 11.

## Quick Start

### 1. Implement a PrincipalResolver

Maps the authenticated user on the request to a Cedar principal string.

```typescript
// src/authz/principal.resolver.ts
import { Injectable } from '@nestjs/common';
import { PrincipalResolver } from '@arbor-authz/nestjs';

@Injectable()
export class MyPrincipalResolver implements PrincipalResolver {
  resolve(user: any, request: any): string {
    // Return a Cedar entity reference string
    return `User::"${user.id}"`;
  }
}
```

### 2. Implement an EntityResolver

Loads the Cedar entities that Arbor needs to evaluate policies. This is where you query your database.

```typescript
// src/authz/entity.resolver.ts
import { Injectable } from '@nestjs/common';
import { EntityResolver, CedarEntity } from '@arbor-authz/nestjs';
import { UsersService } from '../users/users.service';

@Injectable()
export class MyEntityResolver implements EntityResolver {
  constructor(private readonly users: UsersService) {}

  async resolve(params: {
    principal: string;
    resource: string;
    action: string;
    context: Record<string, any>;
    request: any;
  }): Promise<CedarEntity[]> {
    const userId = params.principal.match(/::"(.+)"/)?.[1];
    const user = await this.users.findById(userId);

    return [
      {
        uid: { type: 'User', id: user.id },
        attrs: { role: user.role, verified: user.emailVerified },
        parents: user.teams.map(t => ({ type: 'Team', id: t.id })),
      },
    ];
  }
}
```

### 3. Register the module

```typescript
// app.module.ts
import { Module } from '@nestjs/common';
import { AuthzModule } from '@arbor-authz/nestjs';
import { MyPrincipalResolver } from './authz/principal.resolver';
import { MyEntityResolver } from './authz/entity.resolver';

@Module({
  imports: [
    AuthzModule.forRoot({
      serviceUrl: 'http://localhost:3100',
      principalResolver: MyPrincipalResolver,
      entityResolver: MyEntityResolver,
    }),
  ],
})
export class AppModule {}
```

### 4. Protect your routes

```typescript
import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { AuthzGuard, CedarAction, CedarResource } from '@arbor-authz/nestjs';

@Controller('documents')
@UseGuards(AuthGuard('jwt'), AuthzGuard) // auth first, then authz
export class DocumentsController {
  @Get(':id')
  @CedarAction('viewDocument')
  @CedarResource((req) => `Document::"${req.params.id}"`)
  findOne(@Param('id') id: string) {
    return this.documentsService.findOne(id);
  }

  @Post()
  @CedarAction('createDocument')
  @CedarResource('Document::"new"')
  create(@Body() dto: CreateDocumentDto) {
    return this.documentsService.create(dto);
  }
}
```

That's it. Requests to these routes will be authorized via Cedar policies on your Arbor server.

---

## Core Concepts

### How a request flows through the guard

```
HTTP Request
    │
    ▼
┌──────────────────┐
│  AuthzGuard      │
│                  │
│  1. Read @Cedar* │  ← decorator metadata
│     metadata     │
│                  │
│  2. Extract user │  ← userExtractor(req) → user object
│                  │
│  3. Resolve      │  ← PrincipalResolver.resolve(user, req) → "User::\"alice\""
│     principal    │
│                  │
│  4. Resolve      │  ← @CedarResource value or function
│     resource     │
│                  │
│  5. Build        │  ← { ip, method, path } + @CedarContext
│     context      │
│                  │
│  6. Resolve      │  ← EntityResolver.resolve({ principal, resource, ... })
│     entities     │    queries YOUR database, returns Cedar entities
│                  │
│  7. POST to      │  ← sends { principal, action, resource, context, entities }
│    Arbor server  │    to http://arbor-server:3100/authorize
│                  │
│  8. Verify       │  ← RS256 signature, expiry, nonce, request binding
│    signed token  │
│                  │
│  9. Allow/Deny   │  ← ForbiddenException or pass-through
└──────────────────┘
```

### Cedar entity model

Cedar policies reference **entities** — typed objects with attributes and parent relationships. Your `EntityResolver` builds these from your database so that Cedar can evaluate attribute-based and relationship-based policies.

```typescript
// A CedarEntity has three fields:
{
  uid: { type: 'User', id: 'alice' },        // unique identifier
  attrs: { role: 'admin', verified: true },   // attributes policies can check
  parents: [{ type: 'Team', id: 'eng' }],    // group membership / hierarchy
}
```

### What happens on your Arbor server

Arbor evaluates Cedar policies like:

```cedar
// Allow verified users to view documents
permit(
  principal is User,
  action == Action::"viewDocument",
  resource is Document
)
when { principal.verified == true };

// Allow team leads to delete documents
permit(
  principal in Team::"leads",
  action == Action::"deleteDocument",
  resource is Document
);

// Deny suspended users from everything
forbid(
  principal is User,
  action,
  resource
)
when { principal.suspended == true };
```

---

## Configuration

### forRoot (static)

```typescript
AuthzModule.forRoot({
  serviceUrl: 'http://arbor-server:3100',
  principalResolver: MyPrincipalResolver,
  entityResolver: MyEntityResolver,
  timeout: 3000,          // optional: HTTP timeout in ms (default: 5000)
  onDeny: 'throw',        // optional: 'throw' | 'log' (default: 'throw')
  jwksRefreshInterval: 3600000, // optional: JWKS cache TTL in ms (default: 1 hour)
  userExtractor: (req) => req.auth, // optional: how to get user from request
})
```

### forRootAsync (dynamic / from ConfigService)

```typescript
import { ConfigModule, ConfigService } from '@nestjs/config';

@Module({
  imports: [
    ConfigModule.forRoot(),
    AuthzModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (config: ConfigService) => ({
        serviceUrl: config.getOrThrow('ARBOR_URL'),
        principalResolver: MyPrincipalResolver,
        entityResolver: MyEntityResolver,
        timeout: config.get('ARBOR_TIMEOUT', 5000),
        onDeny: config.get('ARBOR_ON_DENY', 'throw') as 'throw' | 'log',
      }),
      inject: [ConfigService],
    }),
  ],
})
export class AppModule {}
```

### Options reference

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `serviceUrl` | `string` | **required** | URL of your Arbor server |
| `principalResolver` | `Type<PrincipalResolver>` | **required** | Class that maps user → Cedar principal |
| `entityResolver` | `Type<EntityResolver>` | **required** | Class that loads Cedar entities from your DB |
| `userExtractor` | `(req) => any` | `(req) => req.user` | How to get the authenticated user from the request |
| `timeout` | `number` | `5000` | HTTP timeout in ms for Arbor requests |
| `onDeny` | `'throw' \| 'log'` | `'throw'` | `'throw'` returns 403; `'log'` logs and allows |
| `jwksRefreshInterval` | `number` | `3600000` | How often to refresh JWKS public keys (ms) |

---

## Decorators

### @CedarAction(name)

Specifies the Cedar action for a route handler. **This is the trigger** — routes without `@CedarAction` are not protected by the guard.

```typescript
@CedarAction('viewPayment')
```

The guard automatically wraps this as `Action::"viewPayment"` when sending to Arbor.

### @CedarResource(value)

Specifies the Cedar resource. Accepts a static string or a function that receives the request.

```typescript
// Static — same resource for every request
@CedarResource('Dashboard::"main"')

// Dynamic — resource depends on route params
@CedarResource((req) => `Payment::"${req.params.id}"`)

// Dynamic — resource from query
@CedarResource((req) => `Report::"${req.query.reportId}"`)
```

### @CedarContext(fn)

Adds extra key-value pairs to the authorization context. The guard already includes `{ ip, method, path }` automatically.

```typescript
// Add request body fields to the context
@CedarContext((req) => ({
  amount: req.body.amount,
  currency: req.body.currency,
}))

// Add headers
@CedarContext((req) => ({
  origin: req.headers.origin,
  userAgent: req.headers['user-agent'],
}))
```

This lets you write policies like:

```cedar
permit(
  principal is Customer,
  action == Action::"createPayment",
  resource is Payment
)
when { context.amount < principal.dailyLimit };
```

### @SkipAuthz()

Skips authorization for a specific route, even when `AuthzGuard` is applied at the controller level.

```typescript
@Controller('payments')
@UseGuards(AuthGuard('jwt'), AuthzGuard)
export class PaymentsController {
  @Get('health')
  @SkipAuthz()        // no authorization check
  healthCheck() {
    return { status: 'ok' };
  }

  @Get(':id')
  @CedarAction('viewPayment')
  @CedarResource((req) => `Payment::"${req.params.id}"`)
  findOne(@Param('id') id: string) { ... }
}
```

---

## Resolvers

### PrincipalResolver

Maps the authenticated user object to a Cedar principal string.

```typescript
export interface PrincipalResolver {
  resolve(user: any, request: any): string;
}
```

The `user` parameter comes from `userExtractor(req)` (defaults to `req.user`). The `request` is the raw HTTP request, useful when you need headers or other request data.

**Tips:**
- Return the Cedar entity reference format: `Type::"id"`
- Use the user's role or type to choose the Cedar entity type
- The principal **must** match an entity in your `EntityResolver` output

### EntityResolver

Loads Cedar entities from your database for policy evaluation.

```typescript
export interface EntityResolver {
  resolve(params: {
    principal: string;   // e.g., 'Customer::"alice"'
    resource: string;    // e.g., 'Payment::"pay-123"'
    action: string;      // e.g., 'Action::"viewPayment"'
    context: Record<string, any>;
    request: any;        // raw HTTP request
  }): Promise<CedarEntity[]>;
}
```

**Tips:**
- Return entities for both the principal AND the resource
- Include `parents` to model group membership (Cedar `in` operator)
- Only load what's needed — parse the principal/resource strings to get IDs
- The `request` parameter lets you access anything on the HTTP request

---

## Examples

### Example: E-commerce platform

**Scenario:** Customers can view their own orders. Staff can view and refund any order.

```typescript
// principal.resolver.ts
@Injectable()
export class EcommercePrincipalResolver implements PrincipalResolver {
  resolve(user: any): string {
    if (user.isStaff) return `Staff::"${user.id}"`;
    return `Customer::"${user.id}"`;
  }
}

// entity.resolver.ts
@Injectable()
export class EcommerceEntityResolver implements EntityResolver {
  constructor(
    private readonly customers: CustomersService,
    private readonly orders: OrdersService,
  ) {}

  async resolve(params): Promise<CedarEntity[]> {
    const entities: CedarEntity[] = [];

    // Load the principal entity
    const principalMatch = params.principal.match(/^(\w+)::"(.+)"$/);
    const [, principalType, principalId] = principalMatch;

    if (principalType === 'Customer') {
      const customer = await this.customers.findById(principalId);
      entities.push({
        uid: { type: 'Customer', id: principalId },
        attrs: {
          verified: customer.emailVerified,
          tier: customer.tier,
          dailyLimit: customer.dailyLimit,
        },
        parents: [],
      });
    } else if (principalType === 'Staff') {
      entities.push({
        uid: { type: 'Staff', id: principalId },
        attrs: { department: 'support' },
        parents: [{ type: 'StaffRole', id: 'support' }],
      });
    }

    // Load the resource entity
    const resourceMatch = params.resource.match(/^(\w+)::"(.+)"$/);
    if (resourceMatch) {
      const [, resourceType, resourceId] = resourceMatch;
      if (resourceType === 'Order' && resourceId !== 'new') {
        const order = await this.orders.findById(resourceId);
        entities.push({
          uid: { type: 'Order', id: resourceId },
          attrs: {
            amount: order.amount,
            status: order.status,
            customerId: order.customerId,
          },
          parents: [],
        });
      }
    }

    return entities;
  }
}

// orders.controller.ts
@Controller('orders')
@UseGuards(AuthGuard('jwt'), AuthzGuard)
export class OrdersController {
  @Get(':id')
  @CedarAction('viewOrder')
  @CedarResource((req) => `Order::"${req.params.id}"`)
  findOne(@Param('id') id: string) { ... }

  @Post(':id/refund')
  @CedarAction('refundOrder')
  @CedarResource((req) => `Order::"${req.params.id}"`)
  @CedarContext((req) => ({ refundReason: req.body.reason }))
  refund(@Param('id') id: string, @Body() dto: RefundDto) { ... }

  @Post()
  @CedarAction('createOrder')
  @CedarResource('Order::"new"')
  @CedarContext((req) => ({ amount: req.body.amount }))
  create(@Body() dto: CreateOrderDto) { ... }
}
```

**Cedar policies on Arbor:**

```cedar
// Customers can view their own orders
permit(
  principal is Customer,
  action == Action::"viewOrder",
  resource is Order
)
when { resource.customerId == principal.uid.id };

// Staff can view any order
permit(
  principal is Staff,
  action == Action::"viewOrder",
  resource is Order
);

// Only support staff can refund
permit(
  principal in StaffRole::"support",
  action == Action::"refundOrder",
  resource is Order
);

// Verified customers can create orders under their limit
permit(
  principal is Customer,
  action == Action::"createOrder",
  resource is Order
)
when {
  principal.verified == true &&
  context.amount <= principal.dailyLimit
};
```

---

### Example: Multi-tenant SaaS

**Scenario:** Users belong to organizations. They can only access resources within their org.

```typescript
// principal.resolver.ts
@Injectable()
export class TenantPrincipalResolver implements PrincipalResolver {
  resolve(user: any): string {
    return `User::"${user.id}"`;
  }
}

// entity.resolver.ts
@Injectable()
export class TenantEntityResolver implements EntityResolver {
  constructor(
    private readonly users: UsersService,
    private readonly projects: ProjectsService,
  ) {}

  async resolve(params): Promise<CedarEntity[]> {
    const entities: CedarEntity[] = [];
    const userId = params.principal.match(/::"(.+)"/)?.[1];
    const user = await this.users.findById(userId);

    // User with org membership
    entities.push({
      uid: { type: 'User', id: userId },
      attrs: { role: user.orgRole, email: user.email },
      parents: [{ type: 'Org', id: user.orgId }],
    });

    // The org itself
    entities.push({
      uid: { type: 'Org', id: user.orgId },
      attrs: { plan: user.org.plan },
      parents: [],
    });

    // Load the project resource if applicable
    const projectMatch = params.resource.match(/^Project::"(.+)"$/);
    if (projectMatch) {
      const project = await this.projects.findById(projectMatch[1]);
      entities.push({
        uid: { type: 'Project', id: project.id },
        attrs: { name: project.name },
        parents: [{ type: 'Org', id: project.orgId }],
      });
    }

    return entities;
  }
}

// projects.controller.ts
@Controller('projects')
@UseGuards(AuthGuard('jwt'), AuthzGuard)
export class ProjectsController {
  @Get(':id')
  @CedarAction('viewProject')
  @CedarResource((req) => `Project::"${req.params.id}"`)
  findOne(@Param('id') id: string) { ... }

  @Delete(':id')
  @CedarAction('deleteProject')
  @CedarResource((req) => `Project::"${req.params.id}"`)
  remove(@Param('id') id: string) { ... }
}
```

**Cedar policies:**

```cedar
// Users can view projects in their org
permit(
  principal is User,
  action == Action::"viewProject",
  resource is Project
)
when { principal in resource.parent(Org) };

// Only admins can delete projects
permit(
  principal is User,
  action == Action::"deleteProject",
  resource is Project
)
when {
  principal in resource.parent(Org) &&
  principal.role == "admin"
};
```

---

### Example: Role-based hierarchy

**Scenario:** Model role inheritance using Cedar's `in` operator and parent relationships.

```typescript
// entity.resolver.ts — use parents to model role hierarchy
@Injectable()
export class RoleEntityResolver implements EntityResolver {
  async resolve(params): Promise<CedarEntity[]> {
    const userId = params.principal.match(/::"(.+)"/)?.[1];
    const user = await this.users.findById(userId);

    // Build role hierarchy: viewer < editor < admin
    const roleHierarchy: Record<string, string[]> = {
      viewer: [],
      editor: ['viewer'],                    // editor inherits viewer
      admin: ['editor', 'viewer'],           // admin inherits both
    };

    return [
      {
        uid: { type: 'User', id: userId },
        attrs: {},
        parents: [
          { type: 'Role', id: user.role },
          ...roleHierarchy[user.role].map(r => ({ type: 'Role', id: r })),
        ],
      },
    ];
  }
}
```

**Cedar policies:**

```cedar
// Viewers can read
permit(principal in Role::"viewer", action == Action::"read", resource);

// Editors can read + write (inherits viewer via parents)
permit(principal in Role::"editor", action == Action::"write", resource);

// Admins can do anything (inherits editor + viewer)
permit(principal in Role::"admin", action == Action::"delete", resource);
```

---

### Example: Feature flags via context

**Scenario:** Use Cedar context to gate features by environment, time, or request properties.

```typescript
@Controller('reports')
@UseGuards(AuthGuard('jwt'), AuthzGuard)
export class ReportsController {
  @Post('export')
  @CedarAction('exportReport')
  @CedarResource('Report::"export"')
  @CedarContext((req) => ({
    format: req.body.format,         // 'csv' | 'pdf' | 'xlsx'
    rowCount: req.body.rowCount,
    environment: process.env.NODE_ENV,
  }))
  export(@Body() dto: ExportDto) { ... }
}
```

**Cedar policies:**

```cedar
// Everyone can export CSV
permit(
  principal is User,
  action == Action::"exportReport",
  resource
)
when { context.format == "csv" };

// Only premium users can export PDF with more than 1000 rows
permit(
  principal is User,
  action == Action::"exportReport",
  resource
)
when {
  context.format == "pdf" &&
  (context.rowCount <= 1000 || principal.tier == "premium")
};

// Block all exports in staging
forbid(
  principal,
  action == Action::"exportReport",
  resource
)
when { context.environment == "staging" };
```

---

### Example: Custom user extraction

**Scenario:** Your app doesn't use `req.user` — maybe it's `req.auth`, `req.session.user`, or a custom decorator.

```typescript
// Passport puts the user on req.user (default — no config needed)
AuthzModule.forRoot({
  serviceUrl: 'http://arbor:3100',
  principalResolver: MyPrincipalResolver,
  entityResolver: MyEntityResolver,
})

// express-jwt / Auth0 puts it on req.auth
AuthzModule.forRoot({
  serviceUrl: 'http://arbor:3100',
  principalResolver: MyPrincipalResolver,
  entityResolver: MyEntityResolver,
  userExtractor: (req) => req.auth,
})

// Custom header-based auth
AuthzModule.forRoot({
  serviceUrl: 'http://arbor:3100',
  principalResolver: MyPrincipalResolver,
  entityResolver: MyEntityResolver,
  userExtractor: (req) => ({
    id: req.headers['x-user-id'],
    role: req.headers['x-user-role'],
  }),
})

// Session-based auth
AuthzModule.forRoot({
  serviceUrl: 'http://arbor:3100',
  principalResolver: MyPrincipalResolver,
  entityResolver: MyEntityResolver,
  userExtractor: (req) => req.session?.user,
})
```

---

### Example: Audit-only mode (onDeny: 'log')

**Scenario:** You want to roll out authorization gradually — log denials without blocking requests.

```typescript
AuthzModule.forRoot({
  serviceUrl: 'http://arbor:3100',
  principalResolver: MyPrincipalResolver,
  entityResolver: MyEntityResolver,
  onDeny: 'log',  // logs "Authz denied: ..." but allows the request through
})
```

This is useful for:
- Shadow-mode rollout of new policies
- Auditing what would be blocked before enforcing
- Debugging policy issues in production

When ready to enforce, change to `onDeny: 'throw'` (the default).

---

### Example: Manual authorization without guard

**Scenario:** You need to check authorization inside business logic, not just at the route level.

```typescript
import { Injectable } from '@nestjs/common';
import { AuthzClientService, CedarEntity } from '@arbor-authz/nestjs';

@Injectable()
export class PaymentService {
  constructor(private readonly authz: AuthzClientService) {}

  async processRefund(userId: string, paymentId: string, amount: number) {
    // Build entities manually
    const entities: CedarEntity[] = [
      {
        uid: { type: 'User', id: userId },
        attrs: { role: 'support' },
        parents: [],
      },
      {
        uid: { type: 'Payment', id: paymentId },
        attrs: { amount, status: 'completed' },
        parents: [],
      },
    ];

    // Check authorization programmatically
    const allowed = await this.authz.authorize({
      principal: `User::"${userId}"`,
      action: 'Action::"refundPayment"',
      resource: `Payment::"${paymentId}"`,
      context: { refundAmount: amount },
      entities,
    });

    if (!allowed) {
      throw new Error('Not authorized to process this refund');
    }

    // ... proceed with refund
  }
}
```

---

### Example: Microservice / gRPC

**Scenario:** Authorize non-HTTP requests (gRPC, message queues, cron jobs) using `AuthzClientService` directly.

```typescript
import { Injectable } from '@nestjs/common';
import { AuthzClientService } from '@arbor-authz/nestjs';

@Injectable()
export class OrderEventHandler {
  constructor(private readonly authz: AuthzClientService) {}

  async handleOrderCancellation(event: {
    userId: string;
    orderId: string;
    reason: string;
  }) {
    const allowed = await this.authz.authorize({
      principal: `User::"${event.userId}"`,
      action: 'Action::"cancelOrder"',
      resource: `Order::"${event.orderId}"`,
      context: { reason: event.reason, source: 'event-handler' },
      entities: [
        {
          uid: { type: 'User', id: event.userId },
          attrs: {},
          parents: [],
        },
        {
          uid: { type: 'Order', id: event.orderId },
          attrs: {},
          parents: [],
        },
      ],
    });

    if (!allowed) {
      this.logger.warn(`User ${event.userId} denied cancelOrder on ${event.orderId}`);
      return;
    }

    await this.orders.cancel(event.orderId, event.reason);
  }
}
```

---

## API Reference

### AuthzModule

| Method | Description |
|--------|-------------|
| `AuthzModule.forRoot(options)` | Register with static configuration |
| `AuthzModule.forRootAsync(options)` | Register with async/factory configuration |

The module is registered globally — you don't need to import it in every module.

### Decorators

| Decorator | Target | Description |
|-----------|--------|-------------|
| `@CedarAction('name')` | Method | Cedar action name (triggers the guard) |
| `@CedarResource('Type::"id"')` | Method | Static Cedar resource |
| `@CedarResource((req) => string)` | Method | Dynamic Cedar resource from request |
| `@CedarContext((req) => object)` | Method | Additional context key-value pairs |
| `@SkipAuthz()` | Method | Skip authorization for this route |

### Interfaces

#### CedarEntity

```typescript
interface CedarEntity {
  uid: { type: string; id: string };
  attrs: Record<string, any>;
  parents: Array<{ type: string; id: string }>;
}
```

#### PrincipalResolver

```typescript
interface PrincipalResolver {
  resolve(user: any, request: any): string;
}
```

#### EntityResolver

```typescript
interface EntityResolver {
  resolve(params: {
    principal: string;
    resource: string;
    action: string;
    context: Record<string, any>;
    request: any;
  }): Promise<CedarEntity[]>;
}
```

#### AuthzModuleOptions

```typescript
interface AuthzModuleOptions {
  serviceUrl: string;
  entityResolver: Type<EntityResolver>;
  principalResolver: Type<PrincipalResolver>;
  userExtractor?: (req: any) => any;
  jwksRefreshInterval?: number;
  timeout?: number;
  onDeny?: 'throw' | 'log';
}
```

### Exported Services

For advanced use cases, inject these services directly:

| Service | Description |
|---------|-------------|
| `AuthzClientService` | Send authorization requests to Arbor server |
| `TokenVerifierService` | Verify signed decision tokens manually |
| `JwksCacheService` | Access cached JWKS public keys |
| `NonceCacheService` | Check or manage the nonce replay cache |

---

## Security Model

Every authorization decision from Arbor is signed with RS256 and verified by this client. The verification chain ensures:

| Check | What it prevents |
|-------|-----------------|
| **RS256 signature** | Forged or tampered decisions |
| **Token expiry** (5s default) | Stale/replayed decisions from the past |
| **Nonce uniqueness** | Replay attacks (same token used twice) |
| **Request binding** | Token reuse across different requests — principal, action, resource are embedded in the JWT |
| **Context hash** | Context tampering — SHA-256 of the context is embedded |
| **Entity hash** | Entity tampering — SHA-256 of entities is embedded |

The JWKS public keys are fetched from `{serviceUrl}/.well-known/jwks.json` and cached for 1 hour (configurable via `jwksRefreshInterval`).

---

## Troubleshooting

### "Authorization configuration error" (403)

A route has `@CedarAction` but is missing `@CedarResource`. Add `@CedarResource` to the route handler.

### "Authorization service timeout" (403)

The Arbor server didn't respond within the timeout window. Check:
- Is the Arbor server running and reachable?
- Increase `timeout` in module options if your entity resolver is slow

### "Authorization service unavailable" (403)

Network error reaching Arbor. Check connectivity between your app and the Arbor server.

### Routes are not being protected

The guard only activates on routes with `@CedarAction`. Routes without it pass through. Make sure:
- `AuthzGuard` is applied (via `@UseGuards` on the controller or method)
- `@CedarAction('...')` is on each method you want to protect

### "Access denied" when it should be allowed

1. Use the Arbor Admin UI **Test Bench** to evaluate the same request and see which policies matched
2. Check your `EntityResolver` is returning the right entities with correct attributes
3. Check your `PrincipalResolver` is returning the correct Cedar principal string
4. Check your Cedar policies on the Arbor server match the entity types you're sending

### Using with other guards

`AuthzGuard` should come **after** your authentication guard:

```typescript
@UseGuards(AuthGuard('jwt'), AuthzGuard)  // auth first, then authz
```

If auth fails, authz is never reached. If you reverse the order, `AuthzGuard` won't have a user to resolve.

---

## License

MIT
