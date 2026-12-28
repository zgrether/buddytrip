import type { ComponentProps } from "react";
import { SIGN_IN_WORD } from "@/lib/vocabulary";
import { Button } from "./Button";

/** Google's own mark, in its own colors: they may not be changed. */
const G = [
  ["#4285F4", "M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.3h5.9a5 5 0 0 1-2.2 3.3v2.8h3.6c2.1-2 3.3-4.8 3.3-8.2z"], // art: Google's
  ["#34A853", "M12 23c3 0 5.5-1 7.3-2.6l-3.6-2.8c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.300-1.900-6.200-4.500H2.200v2.800A11 11 0 0 0 12 23z"], // art: Google's
  ["#FBBC05", "M5.800 14.200a6.600 6.600 0 0 1 0-4.300V7H2.200a11 11 0 0 0 0 9.900z"], // art: Google's
  ["#EA4335", "M12 5.400c1.600 0 3.100.600 4.200 1.600l3.200-3.200A11 11 0 0 0 2.200 7l3.600 2.800C6.700 7.200 9.100 5.400 12 5.400z"], // art: Google's
] as const;

/** `ds.google_button`. */
export function GoogleButton(props: ComponentProps<"button">) {
  return (
    <Button kind="outline" size="full" className="w-full gap-2.5" {...props}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">{G.map(([color, d]) => <path key={color} fill={color} d={d} />)}</svg>
      {SIGN_IN_WORD.google}
    </Button>
  );
}
