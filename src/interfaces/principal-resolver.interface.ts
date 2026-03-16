export interface PrincipalResolver {
  resolve(user: any, request: any): string;
}

export const PRINCIPAL_RESOLVER = Symbol('PRINCIPAL_RESOLVER');
