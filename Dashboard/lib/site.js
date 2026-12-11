/* Wording shared with the public website (Webapp/lib/site.js says the same). */
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

/** The green line above the website's headline, or null when it should not show. */
export function liveLine(live, answering) {
  const n = Math.max(0, Math.floor(Number(live) || 0));
  if (n === 1) return 'One caller is talking to Fin right now';
  if (n > 1) return (n < 10 ? WORDS[n] : String(n)) + ' callers are talking to Fin right now';
  return answering ? 'Fin is answering calls now' : null;
}
