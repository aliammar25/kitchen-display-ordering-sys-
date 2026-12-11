/** Lightweight viewport + tab visibility hook that pauses offscreen timers/animations safely. */
import { useEffect, useState, type RefObject } from "react";

export function useElementInView(
  targetRef: RefObject<Element | null>,
  threshold = 0.1,
): boolean {
  const [inViewport, setInViewport] = useState(true);
  const [tabVisible, setTabVisible] = useState(
    () =>
      typeof document === "undefined" || document.visibilityState !== "hidden",
  );

  useEffect(() => {
    const onVisibilityChange = () => {
      setTabVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    const el = targetRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        setInViewport(entries.some((entry) => entry.isIntersecting));
      },
      { threshold },
    );
    io.observe(el);
    return () => {
      io.disconnect();
    };
  }, [targetRef, threshold]);

  return inViewport && tabVisible;
}
