/**
 * Copies words that are still on their way. Safari copies only during a tap, and a tap is over once something is waited
 * for, so it's given the promise. A browser that can't take one gets the words when they're here. Throws when neither worked.
 */
export async function copySoon(words: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": words.then((w) => new Blob([w], { type: "text/plain" })) })]);
      return;
    } catch {
      // The other way, which also says it when it's the words that failed.
    }
  }
  await navigator.clipboard.writeText(await words);
}
