/** Plain text site footer: site links, copyright, credit, legal links, theme switch, and build label. */
import { Link } from "@tanstack/react-router";
import { useAppAppearance } from "@/app/locale-context";
import { CODE_OWNER } from "@/config/owner";

const LINK_CLASS = "underline-offset-4 hover:text-foreground hover:underline";

export function SiteFooter() {
  const { locale, theme, toggleTheme } = useAppAppearance();
  const isAr = locale === "ar";
  const nextThemeLabel =
    theme === "dark"
      ? isAr
        ? "الوضع الفاتح"
        : "Light mode"
      : isAr
        ? "الوضع الداكن"
        : "Dark mode";

  return (
    <footer className="border-t border-border px-4 py-6 text-xs text-muted-foreground sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-2">
        <nav
          aria-label={isAr ? "روابط الموقع" : "Site links"}
          className="flex flex-wrap items-center gap-x-4 gap-y-1"
        >
          <Link to="/menu" className={LINK_CLASS}>
            {isAr ? "المنيو" : "Menu"}
          </Link>
          <Link to="/table" className={LINK_CLASS}>
            {isAr ? "الترابيزات" : "Tables"}
          </Link>
          <Link to="/track" className={LINK_CLASS}>
            {isAr ? "تتبع طلبك" : "Track order"}
          </Link>
          <Link to="/about" className={LINK_CLASS}>
            {isAr ? "عن كريف" : "About"}
          </Link>
          <Link to="/account" className={LINK_CLASS}>
            {isAr ? "حسابي" : "Account"}
          </Link>
        </nav>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{isAr ? "© 2026 كريف" : "© 2026 Krave"}</span>
          <span aria-hidden="true">·</span>
          <span>
            {isAr ? "تصميم وتطوير " : "Designed and built by "}
            <a
              href={CODE_OWNER.linkedInUrl}
              target="_blank"
              rel="noreferrer"
              className={LINK_CLASS}
            >
              {CODE_OWNER.name}
            </a>
          </span>
          <span aria-hidden="true">·</span>
          <Link to="/privacy" className={LINK_CLASS}>
            {isAr ? "الخصوصية" : "Privacy"}
          </Link>
          <Link to="/terms" className={LINK_CLASS}>
            {isAr ? "الشروط" : "Terms"}
          </Link>
          <Link to="/staff" className={LINK_CLASS}>
            {isAr ? "بوابة الطاقم" : "Staff portal"}
          </Link>
          <button type="button" onClick={() => toggleTheme()} className={LINK_CLASS}>
            {nextThemeLabel}
          </button>
          <span className="ms-auto">
            <bdi dir="ltr">v{__APP_VERSION__}</bdi>
          </span>
        </p>
      </div>
    </footer>
  );
}
