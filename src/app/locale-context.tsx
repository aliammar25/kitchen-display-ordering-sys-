/** App-wide Language (EN/AR), Text Direction (LTR/RTL), and Theme (Light/Dark) provider. */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { DirectionProvider } from "@/components/ui/direction";

export type AppLocale = "en" | "ar";
export type AppTheme = "light" | "dark";

export interface ThemeTransitionOrigin {
  readonly x: number;
  readonly y: number;
  readonly pointerType?: string;
}

const LOCALE_STORAGE_KEY = "krave-locale";
const THEME_STORAGE_KEY = "krave-theme";


function readStoredLocale(): AppLocale {
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    return stored === "ar" ? "ar" : "en";
  } catch {
    return "en";
  }
}

function readStoredTheme(): AppTheme {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return stored === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function applyThemeToDom(next: AppTheme): void {
  const root = document.documentElement;
  root.classList.toggle("dark", next === "dark");

  const lightColor = "#FBFAF8";
  const darkColor = "#131313";
  const themeColor = next === "dark" ? darkColor : lightColor;
  const metaTags = document.querySelectorAll('meta[name="theme-color"]');
  if (metaTags.length > 0) {
    for (const meta of metaTags) {
      const media = meta.getAttribute("media");
      const resolved =
        media === "(prefers-color-scheme: dark)"
          ? darkColor
          : media === "(prefers-color-scheme: light)"
            ? lightColor
            : themeColor;
      meta.setAttribute("content", resolved);
    }
  } else {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = themeColor;
    document.head.append(meta);
  }

  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
  }
}

interface AppAppearanceContextValue {
  readonly locale: AppLocale;
  readonly setLocale: (next: AppLocale) => void;
  readonly dir: "ltr" | "rtl";
  readonly theme: AppTheme;
  readonly setTheme: (next: AppTheme, origin?: ThemeTransitionOrigin | MouseEvent) => void;
  readonly toggleTheme: (origin?: ThemeTransitionOrigin | MouseEvent) => void;
}

const AppAppearanceContext = createContext<AppAppearanceContextValue | null>(
  null,
);

export function LocaleDirectionProvider({
  children,
}: {
  readonly children: ReactNode;
}) {
  const [locale, setLocaleState] = useState<AppLocale>(readStoredLocale);
  const [theme, setThemeState] = useState<AppTheme>(readStoredTheme);
  const dir: "ltr" | "rtl" = locale === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    document.documentElement.dir = dir;
    document.documentElement.lang = locale === "ar" ? "ar-EG" : "en";
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
    }
  }, [dir, locale]);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
  }, []);

  const setTheme = useCallback(
    (next: AppTheme, _origin?: ThemeTransitionOrigin | MouseEvent) => {
      void _origin;
      if (next === theme) return;
      setThemeState(next);
      applyThemeToDom(next);
    },
    [theme],
  );

  const toggleTheme = useCallback(
    (origin?: ThemeTransitionOrigin | MouseEvent) => {
      setTheme(theme === "dark" ? "light" : "dark", origin);
    },
    [setTheme, theme],
  );

  const value = useMemo<AppAppearanceContextValue>(
    () => ({
      locale,
      setLocale,
      dir,
      theme,
      setTheme,
      toggleTheme,
    }),
    [locale, setLocale, dir, theme, setTheme, toggleTheme],
  );

  return (
    <AppAppearanceContext.Provider value={value}>
      <DirectionProvider direction={dir}>{children}</DirectionProvider>
    </AppAppearanceContext.Provider>
  );
}

export function useAppAppearance(): AppAppearanceContextValue {
  const context = useContext(AppAppearanceContext);
  if (!context) {
    throw new Error(
      "useAppAppearance must be used within LocaleDirectionProvider.",
    );
  }
  return context;
}

/** For shared UI primitives: true when the app is in Arabic, false outside the provider. */
export function useIsArabicUi(): boolean {
  return useContext(AppAppearanceContext)?.locale === "ar";
}
