/** Standard 52-card index value, with ace high (14). */
export const cardValue = (c: number) => (c % 13 || 13) + 1;
