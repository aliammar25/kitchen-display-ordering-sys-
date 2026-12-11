/** Expandable live menu search control filtering dishes by English or Arabic keywords. */
import { useEffect, useRef, useState } from "react";
import { useAppAppearance } from "@/app/locale-context";
import { useKraveStore } from "@/app/store/store-context";
import {
  AppIcon,
  ArrowUpRight01Icon,
  Cancel01Icon,
  Clock01Icon,
  FireIcon,
  Search01Icon,
} from "@/components/icons";
import { DishImage } from "@/components/shared/DishImage";
import type { MenuDish } from "@/data/catalog/menu-catalog";
import { formatEgp } from "@/domain/money";
import { cn } from "@/lib/utils";

interface MenuExpandingSearchProps {
  readonly query: string;
  readonly onQueryChange: (next: string) => void;
  readonly onSelectDish: (dish: MenuDish) => void;
}

const TRENDING_TERMS_EN: ReadonlyArray<string> = [
  "Double Smash",
  "Hot Honey",
  "Charcoal Kofta",
  "Crispy Pie",
];

const TRENDING_TERMS_AR: ReadonlyArray<string> = [
  "دبل سماش",
  "بيبروني",
  "كفتة على الفحم",
  "فطيرة مقرمشة",
];

export function MenuExpandingSearch({
  query,
  onQueryChange,
  onSelectDish,
}: MenuExpandingSearchProps) {
  const { locale } = useAppAppearance();
  const { menuDishes } = useKraveStore();
  const isAr = locale === "ar";

  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<Array<string>>([]);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const term = query.trim().toLowerCase();
  const matches = term
    ? menuDishes.filter(
        (d) =>
          d.nameEn.toLowerCase().includes(term) ||
          d.descEn.toLowerCase().includes(term) ||
          d.nameAr.includes(query.trim()) ||
          d.descAr.includes(query.trim()),
      ).slice(0, 5)
    : [];

  const trending = isAr ? TRENDING_TERMS_AR : TRENDING_TERMS_EN;

  const pickTerm = (label: string) => {
    onQueryChange(label);
    setRecent((prev) =>
      [label, ...prev.filter((item) => item !== label)].slice(0, 3),
    );
    setActiveIndex(0);
    inputRef.current?.focus();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (matches.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % matches.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + matches.length) % matches.length);
    } else if (event.key === "Enter") {
      const picked = matches[activeIndex];
      if (picked) {
        event.preventDefault();
        setRecent((prev) =>
          [
            isAr ? picked.nameAr : picked.nameEn,
            ...prev.filter((i) => i !== (isAr ? picked.nameAr : picked.nameEn)),
          ].slice(0, 3),
        );
        setOpen(false);
        onSelectDish(picked);
      }
    }
  };

  return (
    <div ref={wrapRef} className="relative min-w-0 flex-1 sm:w-52 sm:flex-none lg:w-48 lg:shrink-0">
      <div
        className={cn(
          "flex h-9 items-center gap-2 rounded-full bg-secondary/75 px-3 transition-[background-color,box-shadow] duration-150 dark:bg-white/[0.06]",
          open
            ? "bg-background ring-2 ring-primary/35 dark:bg-card"
            : "hover:bg-secondary",
        )}
      >
        <AppIcon
          icon={Search01Icon}
          size={15}
          className="shrink-0 text-muted-foreground"
        />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={
            open && term && matches.length > 0
              ? "menu-search-listbox"
              : undefined
          }
          aria-activedescendant={
            open && matches[activeIndex]
              ? `menu-search-opt-${matches[activeIndex].id}`
              : undefined
          }
          enterKeyHint="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(event) => {
            onQueryChange(event.target.value);
            setActiveIndex(0);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={isAr ? "ابحث في المنيو…" : "Search dishes…"}
          aria-label={isAr ? "بحث في المنيو" : "Search dishes"}
          className="w-full min-w-0 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground sm:text-sm [&::-webkit-search-cancel-button]:hidden"
        />
        {query.length > 0 ? (
          <button
            type="button"
            aria-label={isAr ? "مسح البحث" : "Clear search"}
            onClick={() => {
              onQueryChange("");
              setActiveIndex(0);
              inputRef.current?.focus();
            }}
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground transition-colors duration-150 hover:text-foreground"
          >
            <AppIcon icon={Cancel01Icon} size={12} />
          </button>
        ) : null}
      </div>

      
        {open ? (
          <div
            key="menu-search-results"
            
            
            
            
            className="absolute start-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] min-w-0 origin-top overflow-hidden rounded-[24px] bg-popover p-2 shadow-2xl lg:start-auto lg:end-0 lg:w-80 lg:origin-top-right rtl:lg:origin-top-left"
          >
            {term ? (
              matches.length > 0 ? (
                <div
                  id="menu-search-listbox"
                  role="listbox"
                  className="flex flex-col gap-1"
                >
                  {matches.map((dish, idx) => (
                    <button
                      key={dish.id}
                      id={`menu-search-opt-${dish.id}`}
                      role="option"
                      aria-selected={activeIndex === idx}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        setOpen(false);
                        onSelectDish(dish);
                      }}
                      className={cn(
                        "flex items-center gap-2.5 rounded-[16px] p-2 text-start transition-colors duration-150",
                        activeIndex === idx
                          ? "bg-secondary"
                          : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-secondary/60",
                      )}
                    >
                      <DishImage
                        src={dish.image}
                        alt={isAr ? dish.nameAr : dish.nameEn}
                        className="size-10 shrink-0 rounded-[12px]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-bold text-foreground">
                          {isAr ? dish.nameAr : dish.nameEn}
                        </p>
                        <bdi
                          dir="ltr"
                          className="text-xs font-bold text-primary-ink tabular-price"
                        >
                          {formatEgp(dish.pricePiasters, locale)}
                        </bdi>
                      </div>
                      <AppIcon
                        icon={ArrowUpRight01Icon}
                        size={14}
                        mirrorInRtl
                        className="shrink-0 text-muted-foreground"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                <p className="px-3 py-5 text-center text-xs text-muted-foreground">
                  {isAr ? "مفيش طبق بالاسم ده" : "No dishes match that search."}
                </p>
              )
            ) : (
              <div className="flex flex-col gap-3 p-1.5">
                {recent.length > 0 ? (
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between px-2">
                      <span className="text-xs font-normal text-muted-foreground">
                        {isAr ? "بحثك الأخير" : "Recent"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setRecent([])}
                        className="text-xs font-normal text-muted-foreground transition-colors duration-150 hover:text-foreground"
                      >
                        {isAr ? "مسح" : "Clear"}
                      </button>
                    </div>
                    {recent.map((label) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => pickTerm(label)}
                        className="flex items-center gap-2 rounded-full px-2.5 py-1.5 text-start text-xs text-foreground transition-colors duration-150 hover:bg-secondary"
                      >
                        <AppIcon
                          icon={Clock01Icon}
                          size={13}
                          className="text-muted-foreground"
                        />
                        <span className="min-w-0 truncate">{label}</span>
                      </button>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-col gap-1">
                  <span className="px-2 text-xs font-normal text-muted-foreground">
                    {isAr ? "الأكثر طلبا" : "House favorites"}
                  </span>
                  {trending.map((label) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => pickTerm(label)}
                      className="flex items-center gap-2 rounded-full px-2.5 py-1.5 text-start text-xs font-normal text-foreground transition-colors duration-150 hover:bg-secondary"
                    >
                      <AppIcon
                        icon={FireIcon}
                        size={13}
                        className="text-primary"
                      />
                      <span className="min-w-0 truncate">{label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : null}
      
    </div>
  );
}
