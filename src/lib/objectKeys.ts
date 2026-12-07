/** Match a closed JSON object shape, independently of property insertion order. */
export function hasExactKeys(value: unknown, expected: readonly string[]): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.keys(value).length === expected.length &&
    expected.every(key => Object.prototype.propertyIsEnumerable.call(value, key));
}
