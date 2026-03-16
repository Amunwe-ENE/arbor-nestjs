import { CedarEntity } from './cedar-entity.interface';

export interface AuthzRequest {
  principal: string;
  action: string;
  resource: string;
  context: Record<string, any>;
  entities: CedarEntity[];
}

export interface AuthzResponse {
  decision: 'Allow' | 'Deny';
  token: string;
  diagnostics: {
    reason: string[];
    errors: string[];
  };
}

export interface VerifiedDecision {
  decision: 'Allow' | 'Deny';
}
