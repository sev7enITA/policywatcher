/** Remove trailing characters from a fixed alphabet, scanning the suffix once.
 * @param {string} value
 * @param {string} characters
 */
export function stripTrailingCharacters(value, characters) {
  let end = value.length;
  while (end > 0 && characters.includes(value[end - 1])) end--;
  return value.slice(0, end);
}
