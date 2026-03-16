import { CedarEntity } from './cedar-entity.interface';

export interface EntityResolver {
  resolve(params: {
    principal: string;
    resource: string;
    action: string;
    context: Record<string, any>;
    request: any;
  }): Promise<CedarEntity[]>;
}

export const ENTITY_RESOLVER = Symbol('ENTITY_RESOLVER');
