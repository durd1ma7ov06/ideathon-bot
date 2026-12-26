/** Mavzu: kompyuternikiga ergashadi, tugma bosilsa shu brauzerda eslab qolinadi. */
const saved = () => { try { return localStorage.getItem('mavzu'); } catch { return null; } };
export const isDark = () => (saved() ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
export const paint = () => { document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; };
export function flip() { try { localStorage.setItem('mavzu', isDark() ? 'light' : 'dark'); } catch { /* xotira yopiq */ } paint(); }
