import type { ComponentProps } from "react";

/** `ds.input_field`. */
export function TextField({ className = "", ...rest }: ComponentProps<"input">) {
  return <input className={`h-[50px] w-full min-w-0 rounded-xl border-[1.5px] border-line bg-card px-3.5 type-input text-ink outline-none placeholder:text-faint focus:border-pen-text ${className}`} {...rest} />;
}
