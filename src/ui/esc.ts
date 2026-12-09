/** Escapes text for innerHTML. Names in a save (rivals, contest results) can come from someone else's save code. */
const ENT: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => ENT[c]);
