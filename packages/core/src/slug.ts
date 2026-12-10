/**
 * GitHub-compatible heading slug. Keeps Unicode letters (ç, ğ, ı, ö, ş, ü …),
 * so `## Güvenlik Notları` → `güvenlik-notları`, like on github.com.
 */
export function slugify(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');
}
