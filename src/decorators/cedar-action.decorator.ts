import { SetMetadata } from '@nestjs/common';

export const CEDAR_ACTION_KEY = 'cedar_action';
export const CedarAction = (actionName: string) =>
  SetMetadata(CEDAR_ACTION_KEY, actionName);
