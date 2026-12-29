import type { ComponentProps } from "react";

/** Stands in for next/link: changes the address without loading the page again. */
export default function Link({ href, prefetch: _prefetch, onClick, ...rest }: ComponentProps<"a"> & { href: string; prefetch?: boolean }) {
  return <a href={href} {...rest} onClick={(e) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); history.pushState(null, "", href); scrollTo({ top: 0, behavior: "instant" });
  }} />;
}
