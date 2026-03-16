import { SetMetadata } from '@nestjs/common';

export const CEDAR_RESOURCE_KEY = 'cedar_resource';
export const CedarResource = (resolver: string | ((req: any) => string)) =>
  SetMetadata(CEDAR_RESOURCE_KEY, resolver);
