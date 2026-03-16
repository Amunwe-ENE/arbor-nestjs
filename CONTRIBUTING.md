# Contributing to @arbor-authz/nestjs

Thanks for your interest in contributing! This guide will help you get started.

## Development Setup

1. **Prerequisites**: Node.js 18+
2. **Clone and install**:
   ```bash
   git clone <repo-url>
   cd arbor-nestjs
   npm install
   ```
3. **Build**:
   ```bash
   npm run build
   ```

## Project Structure

```
src/
  decorators/     # @CedarAction, @CedarResource, @CedarContext, @SkipAuthz
  guards/         # AuthzGuard (CanActivate)
  interfaces/     # Module options, resolver contracts
  services/       # AuthzClientService, TokenVerifierService, JwksCacheService, NonceCacheService
  authz.module.ts # Dynamic module with forRoot / forRootAsync
  index.ts        # Barrel exports
```

## Making Changes

1. Create a feature branch from `main`.
2. Make your changes with clear, focused commits.
3. Ensure the build passes: `npm run build`
4. Test against a running Arbor server instance using the test-consumer app in `arbor-server/test-consumer/`.
5. Open a pull request with a clear description of your changes.

## Code Style

- Follow the existing NestJS module/service/guard pattern.
- Use TypeScript strict mode.
- Export all public API symbols from `src/index.ts`.
- Keep the package lightweight — avoid adding unnecessary dependencies.

## Publishing

This package is published to npm as `@arbor-authz/nestjs`. Only maintainers can publish:

```bash
npm run build
npm publish --access public --dry-run  # verify first
npm publish --access public
```

## Reporting Issues

Open a GitHub issue with:
- A clear title and description
- Steps to reproduce (if a bug)
- Expected vs actual behavior
- Package version and Node version

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
