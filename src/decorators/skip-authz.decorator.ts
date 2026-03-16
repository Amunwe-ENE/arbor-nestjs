import { SetMetadata } from '@nestjs/common';

export const SKIP_AUTHZ_KEY = 'skip_authz';
export const SkipAuthz = () => SetMetadata(SKIP_AUTHZ_KEY, true);
