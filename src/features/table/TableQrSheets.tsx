/** Scannable table invite QR sheet pre-filling table number and PIN for friends. */
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { KraveMark } from "@/components/brand/KraveMark";
import {
  AppIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  Copy01Icon,
  Invoice02Icon,
  QrCode01Icon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { toast } from "@/components/ui/toast";
import { escapeHtml } from "@/lib/html";

const KRAVE_QR_CREST_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">',
  '<rect x="2" y="2" width="60" height="60" rx="16" fill="#FAF7F2" stroke="#EB4A1E" stroke-width="3"/>',
  '<defs><clipPath id="k"><path d="M16 14H28V27.6L38.6 14H51.6L38 31.4L52.4 52H38.8L29.6 38.2L28 40.2V52H16V14Z"/></clipPath></defs>',
  '<g transform="rotate(-5 32 32)">',
  '<path d="M16 14H28V27.6L38.6 14H51.6L38 31.4L52.4 52H38.8L29.6 38.2L28 40.2V52H16V14Z" fill="#181412" stroke="#181412" stroke-width="4" stroke-linejoin="miter"/>',
  '<g clip-path="url(#k)">',
  '<rect x="10" y="10" width="46" height="46" fill="#EB4A1E"/>',
  '<path d="M10 18C18 13 25 23 34 18C42 14 48 21 56 17" stroke="#181412" stroke-width="4" stroke-linecap="round" fill="none"/>',
  '<path d="M10 26C18 21 25 31 34 26C42 22 48 29 56 25" stroke="#181412" stroke-width="4" stroke-linecap="round" fill="none"/>',
  '<path d="M10 34C18 29 25 39 34 34C42 30 48 37 56 33" stroke="#181412" stroke-width="4" stroke-linecap="round" fill="none"/>',
  '<path d="M10 42C18 37 25 47 34 42C42 38 48 45 56 41" stroke="#181412" stroke-width="4" stroke-linecap="round" fill="none"/>',
  '<path d="M10 50C18 45 25 55 34 50C42 46 48 53 56 49" stroke="#181412" stroke-width="4" stroke-linecap="round" fill="none"/>',
  "</g></g></svg>",
].join("");

const KRAVE_QR_CREST_URI = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(KRAVE_QR_CREST_SVG)}`;

function printBrandedQrCardOnly({
  qrSvgMarkup,
  tableNumber,
  pin,
  isAr,
}: {
  readonly qrSvgMarkup: string;
  readonly tableNumber: string;
  readonly pin?: string;
  readonly isAr: boolean;
}) {
  if (typeof document === "undefined") {
    return;
  }

  const safeTable = escapeHtml(tableNumber);
  const safePin = pin ? escapeHtml(pin) : "";
  const titleText = isAr ? `ترابيزة ${safeTable}` : `Table ${safeTable}`;
  const brandText = isAr ? "كريف · المعادي" : "KRAVE · MAADI";
  const ctaText = safePin
    ? isAr
      ? "امسح الكود بكاميرا موبايلك للانضمام للسلة المشتركة"
      : "Scan with your phone camera to join our shared check"
    : isAr
      ? "امسح الكود بكاميرا موبايلك لفتح المنيو والطلب من الترابيزة"
      : "Scan with your phone camera to open the digital menu";
  const pinMarkup = safePin
    ? `<div class="pin"><span>${isAr ? "كود الترابيزة" : "TABLE PIN"}</span><strong>${safePin}</strong></div>`
    : `<div class="route">/table/${safeTable}</div>`;

  const html = `<!doctype html>
<html lang="${isAr ? "ar" : "en"}" dir="${isAr ? "rtl" : "ltr"}">
<head>
<meta charset="utf-8" />
<title>Krave ${titleText} QR</title>
<style>
  @page { margin: 14mm; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; background: #ffffff; font-family: "Plus Jakarta Sans", "IBM Plex Sans Arabic", -apple-system, BlinkMacSystemFont, system-ui, sans-serif; color: #141414; }
  .card { width: 340px; border-radius: 20px; overflow: hidden; border: 1px solid #e8e4de; background: #fbfaf8; }
  .header { background: #141414; color: #ffffff; padding: 18px 22px; display: flex; align-items: center; justify-content: space-between; border-bottom: 4px solid #eb4a1e; }
  .brand { font-size: 13px; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; }
  .badge { background: #eb4a1e; color: #ffffff; padding: 5px 10px; border-radius: 8px; font-size: 13px; font-weight: 700; }
  .body { padding: 26px 24px 22px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 16px; }
  .frame { position: relative; padding: 16px; border-radius: 14px; background: #ffffff; border: 1px solid #e8e4de; }
  .frame svg { display: block; width: 220px; height: 220px; }
  .cta { margin: 0; font-size: 13px; line-height: 1.5; color: #5e5a56; font-weight: 400; max-width: 240px; }
  .pin { display: inline-flex; align-items: center; gap: 10px; background: rgba(235, 74, 30, 0.09); color: #bd330e; padding: 6px 14px; border-radius: 8px; font-size: 13px; font-weight: 700; }
  .pin strong { font-size: 17px; letter-spacing: 0.12em; font-variant-numeric: tabular-nums; direction: ltr; }
  .route { font-size: 13px; color: #5a5a62; font-variant-numeric: tabular-nums; direction: ltr; }
</style>
</head>
<body>
  <div class="card">
    <div class="header">
      <span class="brand">${brandText}</span>
      <span class="badge">${titleText}</span>
    </div>
    <div class="body">
      <div class="frame">${qrSvgMarkup}</div>
      ${pinMarkup}
      <p class="cta">${ctaText}</p>
    </div>
  </div>
</body>
</html>`;

  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
  document.body.append(iframe);

  const win = iframe.contentWindow;
  const doc = iframe.contentDocument;
  if (!win || !doc) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      iframe.remove();
    }, 300);
  };
  win.addEventListener("afterprint", cleanup, { once: true });
  window.setTimeout(() => {
    win.focus();
    win.print();
  }, 120);
}

interface TableInviteQrSheetProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly tableNumber: string;
  readonly pin?: string;
  readonly isAr: boolean;
}

export function TableInviteQrSheet({
  open,
  onOpenChange,
  tableNumber,
  pin,
  isAr,
}: TableInviteQrSheetProps) {
  const [copied, setCopied] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    },
    [],
  );

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://krave.ahmedhesham.workers.dev";
  const hasLivePin = Boolean(pin && pin.length === 4);
  const qrUrl = hasLivePin
    ? `${origin}/table/${encodeURIComponent(tableNumber)}?pin=${encodeURIComponent(pin ?? "")}`
    : `${origin}/table/${encodeURIComponent(tableNumber)}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copiedTimerRef.current = null;
      }, 1800);
      toast.add({
        type: "success",
        title: isAr ? "تم نسخ رابط الترابيزة" : "Table link copied",
        description: hasLivePin
          ? isAr
            ? `ترابيزة ${tableNumber} · كود ${pin}`
            : `Table ${tableNumber} · PIN ${pin}`
          : isAr
            ? `ترابيزة ${tableNumber}`
            : `Table ${tableNumber}`,
      });
    } catch {
      toast.add({
        type: "info",
        title: qrUrl,
      });
    }
  };

  const handlePrint = () => {
    const svgEl = qrWrapRef.current?.querySelector("svg");
    if (!svgEl) {
      return;
    }
    const serialized = new XMLSerializer().serializeToString(svgEl);
    printBrandedQrCardOnly({
      qrSvgMarkup: serialized,
      tableNumber,
      pin: hasLivePin ? pin : undefined,
      isAr,
    });
  };

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      showSwipeHandle={false}
      swipeDirection="down"
    >
      <DrawerContent className="rounded-[28px] sm:rounded-[32px] md:data-[swipe-axis=y]:max-w-[430px]">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-card sm:rounded-[32px]">
          <DrawerHeader className="bg-surface-tint px-5 pt-5 pb-4 text-start">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                  <AppIcon icon={QrCode01Icon} size={18} />
                </span>
                <div className="min-w-0">
                  <DrawerTitle className="truncate text-base font-bold">
                    {hasLivePin
                      ? isAr
                        ? `كود الانضمام · ترابيزة ${tableNumber}`
                        : `Scan to Join Table ${tableNumber}`
                      : isAr
                        ? `كود ترابيزة ${tableNumber}`
                        : `Table ${tableNumber} QR`}
                  </DrawerTitle>
                  <DrawerDescription className="text-xs text-muted-foreground">
                    {hasLivePin
                      ? isAr
                        ? "خلّي صحابك يمسحوه من موبايلك للانضمام للسلة فورا."
                        : "Show on your phone, friends scan and join with PIN pre-filled."
                      : isAr
                        ? "ورّي الكود لصحابك على الترابيزة لو الكارت الورقي مش واضح."
                        : "Share on your screen if the printed table card is missing or worn."}
                  </DrawerDescription>
                </div>
              </div>
              <DrawerClose
                render={
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={isAr ? "إغلاق" : "Close"}
                    className="shrink-0 rounded-full"
                  />
                }
              >
                <AppIcon icon={Cancel01Icon} size={16} />
              </DrawerClose>
            </div>
          </DrawerHeader>

          <div className="flex min-h-0 flex-1 flex-col items-center gap-4 overflow-y-auto overscroll-contain p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:p-6">
            {/* Collectible Branded Krave Maadi Tabletop QR Card */}
            <div className="w-full max-w-[308px] overflow-hidden rounded-[24px] bg-[#faf7f2] text-[#181412] shadow-card-hover">
              {/* Signature Dark Pass Brand Top Bar with Ember Rim */}
              <div className="relative flex items-center justify-between gap-2 border-b-[3px] border-primary bg-[#181412] px-4 py-3 text-[#faf7f2]">
                <div className="flex items-center gap-2">
                  <KraveMark variant="ember" className="size-6" />
                  <div className="flex flex-col leading-none">
                    <span className="text-xs font-bold tracking-[0.14em] uppercase">
                      {isAr ? "كريف" : "KRAVE"}
                    </span>
                    <span className="mt-0.5 text-xs font-normal tracking-[0.08em] text-white/65 uppercase">
                      {isAr ? "المعادي" : "MAADI"}
                    </span>
                  </div>
                </div>
                <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-bold text-white tabular-price">
                  {isAr ? `ترابيزة ${tableNumber}` : `TABLE ${tableNumber}`}
                </span>
              </div>

              {/* Framed High-Contrast Scannable QR with Embedded Krave Crest & Ember Corner Brackets */}
              <div className="flex flex-col items-center gap-3.5 px-5 pt-5 pb-4">
                <div className="krave-qr-halo relative rounded-2xl bg-white p-3.5 shadow-xs">
                  {/* Subtle Brand Ember Corner Registration Marks */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 left-1.5 size-3.5 rounded-tl-md border-t-2 border-l-2 border-primary"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1.5 right-1.5 size-3.5 rounded-tr-md border-t-2 border-r-2 border-primary"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-1.5 left-1.5 size-3.5 rounded-bl-md border-b-2 border-l-2 border-primary"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-1.5 bottom-1.5 size-3.5 rounded-br-md border-r-2 border-b-2 border-primary"
                  />
                  <div ref={qrWrapRef}>
                    <QRCodeSVG
                      value={qrUrl}
                      size={204}
                      level="H"
                      bgColor="#ffffff"
                      fgColor="#181412"
                      imageSettings={{
                        src: KRAVE_QR_CREST_URI,
                        width: 46,
                        height: 46,
                        excavate: true,
                      }}
                    />
                  </div>
                </div>

                {hasLivePin ? (
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-primary/10 px-3.5 py-1.5 text-xs font-bold text-[#b8320e]">
                    <span>{isAr ? "كود الترابيزة:" : "Table PIN:"}</span>
                    <bdi
                      dir="ltr"
                      className="text-sm font-bold tracking-widest tabular-price"
                    >
                      {pin}
                    </bdi>
                  </div>
                ) : (
                  <bdi
                    dir="ltr"
                    className="rounded-2xl bg-[#efe8de] px-3 py-1 text-xs font-bold text-[#5b524b]"
                  >
                    /table/{tableNumber}
                  </bdi>
                )}

                <p className="text-center text-xs leading-snug font-normal text-[#5e554e]">
                  {hasLivePin
                    ? isAr
                      ? "امسح الكود بالكاميرا, هتدخل الترابيزة والسلة المشتركة فورا"
                      : "Scan with any phone camera to join this table's shared bag"
                    : isAr
                      ? "امسح الكود لفتح المنيو والطلب مباشرة من هذه الترابيزة"
                      : "Scan with any phone camera to open this table's menu"}
                </p>
              </div>
            </div>

            {/* Clean Copy + Isolated Card-Only Print Actions */}
            <div className="grid w-full max-w-[308px] grid-cols-2 gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={() => {
                  void handleCopy();
                }}
                className="h-11 rounded-full text-xs font-bold active:scale-[0.97]"
              >
                <AppIcon
                  icon={copied ? CheckmarkCircle02Icon : Copy01Icon}
                  size={15}
                />
                <span>
                  {copied
                    ? isAr
                      ? "تم النسخ"
                      : "Copied"
                    : isAr
                      ? "نسخ الرابط"
                      : "Copy Link"}
                </span>
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="lg"
                onClick={handlePrint}
                className="h-11 rounded-full text-xs font-bold active:scale-[0.97]"
              >
                <AppIcon icon={Invoice02Icon} size={15} />
                <span>{isAr ? "طباعة الكارت" : "Print Card"}</span>
              </Button>
            </div>
          </div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
