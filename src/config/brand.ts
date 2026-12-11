/** Static Krave & FlameLink brand constants, Maadi location details, and social links. */
export type RestaurantSocialPlatform = "instagram" | "x" | "tiktok";

export interface RestaurantSocialLink {
  readonly id: RestaurantSocialPlatform;
  readonly label: string;
  readonly href: string;
}

export interface RestaurantBrandConfig {
  readonly nameEn: string;
  readonly nameAr: string;
  readonly taglineEn: string;
  readonly taglineAr: string;
  readonly locationEn: string;
  readonly locationAr: string;
  readonly mapsUrl: string;
  readonly hoursEn: string;
  readonly hoursAr: string;
  readonly phoneDisplay: string;
  readonly phoneHref: string;
  readonly email: string;
  readonly socialLinks: ReadonlyArray<RestaurantSocialLink>;
}

export const RESTAURANT_BRAND: RestaurantBrandConfig = {
  nameEn: "Krave",
  nameAr: "كريف",
  taglineEn:
    "The joy of dining together, with the ease of a digital menu.",
  taglineAr: "متعة القعدة سوا في المطعم، بسهولة المنيو الديجيتال.",
  locationEn: "Road 9, Maadi, Cairo",
  locationAr: "شارع 9، المعادي، القاهرة",
  mapsUrl: "https://maps.google.com/?q=29.9602,31.2569",
  hoursEn: "Daily, 12 PM – 1 AM",
  hoursAr: "يوميا من 12 الظهر حتى 1 صباحا",
  phoneDisplay: "+20 2 2380 4250",
  phoneHref: "tel:+20223804250",
  email: "hello@krave.eg",
  socialLinks: [
    { id: "instagram", label: "Instagram", href: "https://krave.eg/instagram" },
    { id: "x", label: "X", href: "https://krave.eg/x" },
    { id: "tiktok", label: "TikTok", href: "https://krave.eg/tiktok" },
  ],
};

export const PLATFORM_BRAND = {
  name: "FlameLink",
  passNameEn: "FlameLink Pass",
  passNameAr: "فليم لينك باس",
  poweredByEn: "Powered by FlameLink",
  poweredByAr: "يعمل بنظام FlameLink",
} as const;
