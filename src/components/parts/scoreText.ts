/** A score as shown (`ds.num`): a real minus sign, and never red. */
export const scoreText = (value: number): string => (value < 0 ? `\u2212${-value}` : String(value));
