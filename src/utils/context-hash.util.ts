import * as crypto from 'crypto';

function sortKeys(obj: any): any {
  if (Array.isArray(obj)) return obj.map(sortKeys);
  if (obj && typeof obj === 'object') {
    const sorted: Record<string, any> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = sortKeys(obj[key]);
    }
    return sorted;
  }
  return obj;
}

export function canonicalize(obj: any): string {
  return JSON.stringify(sortKeys(obj));
}

export function sha256(data: string): string {
  return 'sha256:' + crypto.createHash('sha256').update(data).digest('hex');
}

export function hashContext(context: Record<string, any>): string {
  return sha256(canonicalize(context));
}
