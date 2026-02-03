import { useEffect, useRef } from "react";

export function useBottomSentinel<T extends HTMLElement>(opts: {
  enabled: boolean;
  onVisible: () => void;
  root?: HTMLElement | null;
}) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    if (!opts.enabled) return;
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) opts.onVisible();
      },
      // Keep margin small/zero to avoid "auto-loading" many pages without user scroll.
      { root: opts.root ?? null, rootMargin: "0px 0px 0px 0px", threshold: 0.01 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [opts.enabled, opts.onVisible, opts.root]);

  return ref;
}
