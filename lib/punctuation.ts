// French puts a non-breaking space before ? and : ("Supprimer ?", "Stock : 3"); English puts none ("Delete?", "Stock: 3").
// Shared templates take the mark from here, so neither language borrows the other's typography.
const NBSP = '\u00a0';

/** "Delete?" in English, "Supprimer ?" in French. */
export const askIn = (text: string, fr: boolean) => `${text}${fr ? NBSP : ''}?`;

/** The colon after a label: ":" in English, " :" (non-breaking) in French. Follow it with a plain space. */
export const colonIn = (fr: boolean) => (fr ? `${NBSP}:` : ':');
