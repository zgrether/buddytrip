/** On what takes a score: its boxes and the keypad's keys. They keep the focus once tapped, and Enter there still means Next. */
export const ENTER_IS_NEXT = { "data-enter-is-next": "" };

/** Enter is the focused button's or link's to take, and not Next (#1860). */
export function entersItself(on: Element): boolean {
  return !!on.closest?.("button, a")?.matches(":not([data-enter-is-next], [data-enter-is-next] *)");
}
