import { SetMetadata } from '@nestjs/common';

export const CEDAR_CONTEXT_KEY = 'cedar_context';
export const CedarContext = (builder: (req: any) => Record<string, any>) =>
  SetMetadata(CEDAR_CONTEXT_KEY, builder);
