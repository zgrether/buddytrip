import { Lock } from "lucide-react";
import type { ComponentProps } from "react";
import { GEAR_WORD } from "@/lib/vocabulary";

const KIND = {
  /** The one action that settles something. */
  settle: "bg-pen text-on-pen",
  outline: "border-[1.5px] border-line bg-card text-ink",
  /** The settling action where it mustn't compete with the keypad's Next. */
  pen: "border-[1.5px] border-pen-text bg-card text-pen-text",
  /** Beside the main action, on Ink. */
  band: "border-[1.5px] border-band-line text-band-text",
  /** Opens the question before something is removed. */
  danger: "border-[1.5px] border-danger-line bg-card text-danger-text",
  /** Deletes, once it's been asked. */
  dangerDo: "border-[1.5px] border-danger-line bg-danger-line text-card",
  /** Adds a row. */
  add: "border-[1.5px] border-dashed border-faint text-ink",
} as const;
const SIZE = { small: "min-h-[34px] rounded-full px-3 type-chip", medium: "min-h-11 rounded-full px-[18px] type-button", full: "min-h-13 px-6 type-button" } as const;

/** `ds.btn`'s look, for a link that is drawn as one. */
export const buttonLook = (kind: keyof typeof KIND = "settle", size: keyof typeof SIZE = "small") =>
  `inline-flex cursor-pointer touch-manipulation items-center justify-center gap-1.5 text-center disabled:cursor-default ${KIND[kind]} ${SIZE[size]} ${size === "full" ? (kind === "add" ? "rounded-xl" : "rounded-full") : ""}`;

const OFF = "disabled:bg-raised disabled:text-faint";

/**
 * `ds.btn` locked: it can't be used as things are, and `SettingsLocked` by it says why. Its look doesn't change, but for
 * the lock in front.
 */
export function LockedButton({ kind, size, className = "", children }: Pick<ComponentProps<typeof Button>, "kind" | "size" | "className" | "children">) {
  return <button type="button" disabled className={`${buttonLook(kind, size)} ${className}`}><Lock aria-hidden="true" size={16} className="shrink-0" />{children}<span className="sr-only">{GEAR_WORD.locked}</span></button>;
}

/** `ds.btn`: `full` is a page's or a sheet's main action, `medium` is a card's one action, and `small` goes in a card. */
export function Button({ kind, size, className = "", ...rest }: ComponentProps<"button"> & { kind?: keyof typeof KIND; size?: keyof typeof SIZE }) {
  return <button type="button" className={`${buttonLook(kind, size)} ${OFF} ${className}`} {...rest} />;
}

/** `ds.text_button`: an action that is only its words. */
export function TextButton({ quiet = false, danger = false, className = "", ...rest }: ComponentProps<"button"> & { quiet?: boolean; /** Opens the question before something is gone for good. */ danger?: boolean }) {
  return <button type="button" className={`min-h-11 cursor-pointer px-4 type-chip disabled:cursor-default disabled:text-faint ${danger ? "text-danger-text" : quiet ? "text-quiet" : "text-pen-text"} ${className}`} {...rest} />;
}
