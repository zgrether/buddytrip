const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Enough to ask about it, or to send it. Whether it's a good one is the database's to say. */
export const looksLikeEmail = (typed: string) => EMAIL.test(typed.trim());
