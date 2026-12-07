/** Generate a UUID for a locally-created record. */
export function newId(): string {
  return crypto.randomUUID()
}
