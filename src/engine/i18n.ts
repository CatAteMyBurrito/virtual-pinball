// Two languages. Both texts stand next to each other where they are used: tr('Ja', 'Yes').
// The setting is applied before drawing, so read the texts at run time, never into a constant.
export type Language = 'de' | 'en';

let current: Language = 'de';
export function setLanguage(language: Language) {
  current = language;
  if (typeof document !== 'undefined') document.documentElement.lang = language;
}
export const language = () => current;
export const tr = (de: string, en: string) => (current === 'de' ? de : en);
export const num = (n: number, options?: Intl.NumberFormatOptions) => n.toLocaleString(tr('de-DE', 'en-GB'), options);
