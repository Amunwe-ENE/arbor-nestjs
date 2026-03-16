export interface CedarEntity {
  uid: { type: string; id: string };
  attrs: Record<string, any>;
  parents: Array<{ type: string; id: string }>;
}
