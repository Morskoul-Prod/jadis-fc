/** N'autorise que les chemins internes, pour éviter une redirection vers un autre site. */
export function safeRedirect(target: unknown): string {
  return typeof target === 'string' && /^\/(?![/\\])/.test(target) ? target : '/'
}
