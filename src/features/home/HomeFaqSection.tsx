/** Homepage collapsible FAQ accordion covering Maadi hours, reservations, and payment. */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { AppIcon, ArrowDown01Icon } from "@/components/icons";
import { FAQ_ITEMS } from "@/features/home/faq-items";
import { cn } from "@/lib/utils";

export function calculateFaqReservedHeight(
  questionsHeight: number,
  panelHeights: ReadonlyArray<number>,
  answerHeights: ReadonlyArray<number>,
): number {
  const closedHeight = Math.max(
    0,
    questionsHeight - panelHeights.reduce((height, panel) => height + panel, 0),
  );
  const tallestAnswer = Math.max(0, ...answerHeights);
  return Math.ceil(closedHeight + tallestAnswer + 2);
}

export function HomeFaqSection() {
  const { locale } = useAppAppearance();
  const isAr = locale === "ar";
  const baseId = useId();
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const questionsRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLDivElement | null>(null);
  const reservedHeightRef = useRef(0);
  const [reservedHeight, setReservedHeight] = useState(0);

  const measureReservedHeight = useCallback((): void => {
    const questions = questionsRef.current;
    const measure = measureRef.current;
    if (!questions || !measure) {
      return;
    }
    const panelHeights = Array.from(
      questions.querySelectorAll<HTMLElement>('[role="region"]'),
    ).map((panel) => panel.getBoundingClientRect().height);
    const answerHeights = Array.from(measure.children).map((child) =>
      child.getBoundingClientRect().height,
    );
    const target = calculateFaqReservedHeight(
      questions.getBoundingClientRect().height,
      panelHeights,
      answerHeights,
    );
    if (target <= 0 || Math.abs(target - reservedHeightRef.current) <= 1) {
      return;
    }
    reservedHeightRef.current = target;
    setReservedHeight(target);
  }, []);

  useLayoutEffect(() => {
    measureReservedHeight();
  }, [isAr, measureReservedHeight]);

  useEffect(() => {
    const questions = questionsRef.current;
    const measure = measureRef.current;
    if (!questions || !measure) {
      return;
    }

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(measureReservedHeight);
      questions.querySelectorAll("h3").forEach((header) => observer.observe(header));
      Array.from(measure.children).forEach((answer) => observer.observe(answer));
      return () => observer.disconnect();
    }

    window.addEventListener("resize", measureReservedHeight, { passive: true });
    return () => {
      window.removeEventListener("resize", measureReservedHeight);
    };
  }, [isAr, measureReservedHeight]);

  return (
    <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
      <div className="grid grid-cols-1 content-start items-start gap-8 lg:grid-cols-12 lg:gap-12">
        <div className="flex flex-col gap-2.5 lg:sticky lg:top-[calc(var(--nav-bar-offset)+1.5rem)] lg:col-span-4 lg:self-start">
          <h2 className="text-3xl font-bold tracking-[-0.03em] text-balance sm:text-4xl">
            {isAr ? "الأسئلة الشائعة" : "Common questions"}
          </h2>
        </div>

        <div
          className="relative lg:col-span-8"
          style={
            reservedHeight > 0 ? { minHeight: `${reservedHeight}px` } : undefined
          }
        >
          <div
            ref={questionsRef}
            className="divide-y divide-border/65 border-y border-border/65"
          >
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openIndex === idx;
              const triggerId = `${baseId}-faq-trigger-${idx}`;
              const panelId = `${baseId}-faq-panel-${idx}`;
              return (
                <div key={item.qEn}>
                  <h3 className="m-0">
                    <button
                      id={triggerId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenIndex(isOpen ? null : idx)}
                      className="group flex w-full items-center justify-between gap-4 rounded-lg py-4.5 text-start text-sm font-bold text-foreground transition-colors duration-200 ease-[var(--ease-out)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:ring-offset-2 sm:py-5 sm:text-base [@media(hover:hover)_and_(pointer:fine)]:hover:text-primary-ink"
                    >
                      <span className="text-balance">
                        {isAr ? item.qAr : item.qEn}
                      </span>
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full transition-[scale,background-color,color] duration-200 ease-[var(--ease-out)] group-active:scale-[0.94]",
                          isOpen
                            ? "bg-primary text-primary-foreground"
                            : "bg-surface-tint text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:group-hover:bg-secondary",
                        )}
                      >
                        <AppIcon
                          icon={ArrowDown01Icon}
                          size={15}
                          className={cn(
                            "transition-[rotate] duration-[220ms] ease-[var(--ease-out)]",
                            isOpen ? "rotate-180" : "rotate-0",
                          )}
                        />
                      </span>
                    </button>
                  </h3>

                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={triggerId}
                    aria-hidden={!isOpen}
                    inert={!isOpen}
                    data-faq-open={isOpen ? "true" : undefined}
                    className={cn(
                      "grid transition-[grid-template-rows] duration-[240ms] ease-[var(--ease-out)]",
                      isOpen
                        ? "grid-rows-[1fr]"
                        : "pointer-events-none grid-rows-[0fr]",
                    )}
                  >
                    <div className="overflow-hidden">
                      <div
                        className={cn(
                          "pb-5 pe-10 transition-[opacity,translate] ease-[var(--ease-out)]",
                          isOpen
                            ? "translate-y-0 opacity-100 duration-[220ms] delay-[30ms]"
                            : "-translate-y-1 opacity-0 duration-[120ms] delay-0",
                        )}
                      >
                        <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                          {isAr ? item.aAr : item.aEn}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div
            ref={measureRef}
            aria-hidden="true"
            className="pointer-events-none invisible absolute inset-x-0 top-0"
          >
            {FAQ_ITEMS.map((item) => (
              <div key={item.qEn} className="pb-5 pe-10">
                <p className="text-sm leading-relaxed text-pretty text-muted-foreground">
                  {isAr ? item.aAr : item.aEn}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
