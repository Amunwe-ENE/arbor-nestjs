import { CedarEntity } from '../interfaces/cedar-entity.interface';
import { canonicalize, sha256 } from './context-hash.util';

export function hashEntities(entities: CedarEntity[]): string {
  return sha256(canonicalize(entities));
}
