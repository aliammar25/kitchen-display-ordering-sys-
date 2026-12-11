/** Static Krave bilingual menu categories, burgers, pizzas, grills, and sides catalog. */
import { BURGER_AND_PIZZA_DISHES } from "@/data/catalog/burgers-and-pizza";
import { HOT_DRINKS_AND_SWEETS_DISHES } from "@/data/catalog/menu-hot-bar-and-sweets";

export type DishCategoryId =
  | "smash-burgers"
  | "stone-deck-pizza"
  | "charcoal-grill-bowls"
  | "sides-sharing"
  | "drinks-hot-pies"
  | "hot-drinks"
  | "desserts";

export type DishStation = "cast-iron" | "stone-oven" | "oak-charcoal" | "bar";

export type DishTag =
  | "signature"
  | "spicy"
  | "charcoal"
  | "vegetarian"
  | "keto"
  | "high-protein"
  | "gluten-free"
  | "sharing";

export interface ModifierOption {
  readonly id: string;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly deltaPiasters: number;
}

export interface DishCategoryMeta {
  readonly id: DishCategoryId;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly shortEn: string;
  readonly shortAr: string;
}

export interface MenuDish {
  readonly id: string;
  readonly slug: string;
  readonly category: DishCategoryId;
  readonly station: DishStation;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly descEn: string;
  readonly descAr: string;
  readonly pricePiasters: number;
  readonly kcal: number;
  readonly specEn: string;
  readonly specAr: string;
  readonly image: string;
  readonly tags: ReadonlyArray<DishTag>;
  readonly allergensEn: ReadonlyArray<string>;
  readonly allergensAr: ReadonlyArray<string>;
  readonly requiredLabelEn: string;
  readonly requiredLabelAr: string;
  readonly requiredOptions: ReadonlyArray<ModifierOption>;
  readonly extras: ReadonlyArray<ModifierOption>;
  readonly soldOut?: boolean; readonly isArchived?: boolean; readonly imageStorageId?: string; readonly sortOrder?: number;
}

export const MENU_CATEGORIES: ReadonlyArray<DishCategoryMeta> = [
  {
    id: "smash-burgers",
    labelEn: "Smash Burgers",
    labelAr: "سماش برجر",
    shortEn: "Burgers",
    shortAr: "برجر",
  },
  {
    id: "stone-deck-pizza",
    labelEn: "Pizza",
    labelAr: "بيتزا",
    shortEn: "Pizza",
    shortAr: "بيتزا",
  },
  {
    id: "charcoal-grill-bowls",
    labelEn: "Charcoal Grill & Bowls",
    labelAr: "مشويات على الفحم وبولز",
    shortEn: "Grill",
    shortAr: "مشويات",
  },
  {
    id: "sides-sharing",
    labelEn: "Fries, Dips & Sharing",
    labelAr: "بطاطس وصوصات وشيرينج",
    shortEn: "Sides",
    shortAr: "بطاطس وشيرينج",
  },
  {
    id: "drinks-hot-pies",
    labelEn: "Cold Drinks & Refreshers",
    labelAr: "مشروبات ساقعة",
    shortEn: "Cold Drinks",
    shortAr: "ساقع",
  },
  {
    id: "hot-drinks",
    labelEn: "Hot Drinks & Coffee Bar",
    labelAr: "مشروبات سخنة وقهوة",
    shortEn: "Hot Drinks",
    shortAr: "سخن",
  },
  {
    id: "desserts",
    labelEn: "Hot Pies & Sweets",
    labelAr: "حلويات وفطاير سخنة",
    shortEn: "Sweets",
    shortAr: "حلويات",
  },
];

const GRILL_SIDE_OPTIONS: ReadonlyArray<ModifierOption> = [
  {
    id: "saffron-rice",
    labelEn: "Saffron Basmati Rice",
    labelAr: "رز بسمتي بالزعفران",
    deltaPiasters: 0,
  },
  {
    id: "baladi-pita",
    labelEn: "Charred Baladi Pita & Greens",
    labelAr: "عيش بلدي مشوي وخضار",
    deltaPiasters: 0,
  },
];

const GRILL_EXTRAS: ReadonlyArray<ModifierOption> = [
  {
    id: "extra-skewer",
    labelEn: "Add 1 Charcoal Skewer",
    labelAr: "سيخ مشوي زيادة",
    deltaPiasters: 11_500,
  },
  {
    id: "extra-tahina",
    labelEn: "Stone-Ground Tahina",
    labelAr: "طحينة بلدي زيادة",
    deltaPiasters: 3000,
  },
];

const FRIES_SIZE_OPTIONS: ReadonlyArray<ModifierOption> = [
  {
    id: "regular",
    labelEn: "Regular Bowl",
    labelAr: "حجم عادي",
    deltaPiasters: 0,
  },
  {
    id: "table-share",
    labelEn: "Table Share Size",
    labelAr: "حجم كبير للترابيزة",
    deltaPiasters: 6500,
  },
];

const FRIES_EXTRAS: ReadonlyArray<ModifierOption> = [
  {
    id: "krave-sauce",
    labelEn: "Krave House Sauce",
    labelAr: "صوص كريف البيتي",
    deltaPiasters: 3000,
  },
  {
    id: "warm-cheddar",
    labelEn: "Warm Cheddar Pour",
    labelAr: "صوص شيدر سخن",
    deltaPiasters: 4500,
  },
];

const DRINK_ICE_OPTIONS: ReadonlyArray<ModifierOption> = [
  {
    id: "crisp-ice",
    labelEn: "Over Clear Ice",
    labelAr: "بالتلج الفريش",
    deltaPiasters: 0,
  },
  {
    id: "light-ice",
    labelEn: "Light Ice",
    labelAr: "تلج خفيف",
    deltaPiasters: 0,
  },
];

export const MENU_DISHES: ReadonlyArray<MenuDish> = [
  ...BURGER_AND_PIZZA_DISHES,
  {
    id: "charcoal-kofta-platter",
    slug: "charcoal-kofta-platter",
    category: "charcoal-grill-bowls",
    station: "oak-charcoal",
    nameEn: "Charcoal Kofta Platter",
    nameAr: "طبق كفتة على الفحم",
    descEn:
      "Three hand-minced beef and lamb kofta skewers over live charcoal, charred tomato, sumac-parsley onion, warm baladi pita, and tahina.",
    descAr:
      "3 أسياخ كفتة لحم وضاني مشوية على الفحم، طماطم مشوية، بصل بالسماق والبقدونس، عيش بلدي سخن، وطحينة.",
    pricePiasters: 38_500,
    kcal: 820,
    specEn: "270g · 3 skewers",
    specAr: "270 جم · 3 أسياخ",
    image: "/images/dish-charcoal-kofta.jpg",
    tags: ["signature", "charcoal", "high-protein"],
    allergensEn: ["Sesame", "Gluten"],
    allergensAr: ["سمسم", "جلوتين"],
    requiredLabelEn: "Served With",
    requiredLabelAr: "التقديم مع",
    requiredOptions: GRILL_SIDE_OPTIONS,
    extras: GRILL_EXTRAS,
  },
  {
    id: "herb-shish-tawook",
    slug: "herb-shish-tawook",
    category: "charcoal-grill-bowls",
    station: "oak-charcoal",
    nameEn: "Herb Shish Tawook",
    nameAr: "شيش طاووق بالأعشاب",
    descEn:
      "Yogurt, garlic, and lemon-marinated chicken thigh skewers seared over charcoal with blistered peppers, warm pita, and whipped toum.",
    descAr:
      "أسياخ أوراك فراخ متبلة بالزبادي والتوم والليمون ومشوية على الفحم، مع فلفل ألوان مشوي، عيش سخن، وتومية.",
    pricePiasters: 32_500,
    kcal: 690,
    specEn: "250g · Charcoal Grill",
    specAr: "250 جم · على الفحم",
    image: "/images/dish-shish-tawook.jpg",
    tags: ["charcoal", "high-protein"],
    allergensEn: ["Dairy", "Gluten"],
    allergensAr: ["ألبان", "جلوتين"],
    requiredLabelEn: "Served With",
    requiredLabelAr: "التقديم مع",
    requiredOptions: GRILL_SIDE_OPTIONS,
    extras: GRILL_EXTRAS,
  },
  {
    id: "high-protein-chicken-bowl",
    slug: "high-protein-chicken-bowl",
    category: "charcoal-grill-bowls",
    station: "oak-charcoal",
    nameEn: "High-Protein Grilled Chicken Bowl",
    nameAr: "بول فراخ مشوية بالبروتين",
    descEn:
      "Charcoal-grilled chicken breast over steamed basmati and quinoa, roasted broccoli, cherry tomatoes, avocado, and lemon-herb dressing.",
    descAr:
      "صدور فراخ مشوية على الفحم مع رز بسمتي وكينوا، بروكلي مشوي، طماطم شيري، أفوكادو، ودريسينج ليمون وأعشاب.",
    pricePiasters: 31_500,
    kcal: 560,
    specEn: "48g protein · Gluten-Free",
    specAr: "48 جم بروتين · خالي جلوتين",
    image: "/images/dish-chicken-bowl.jpg",
    tags: ["charcoal", "high-protein", "gluten-free"],
    allergensEn: ["None"],
    allergensAr: ["لا يوجد"],
    requiredLabelEn: "Bowl Base",
    requiredLabelAr: "أساس البول",
    requiredOptions: [
      { id: "basmati-quinoa", labelEn: "Basmati & Quinoa", labelAr: "بسمتي وكينوا", deltaPiasters: 0 },
      { id: "roasted-greens", labelEn: "All Greens (Low-Carb)", labelAr: "خضار مشوي (لو كارب)", deltaPiasters: 0 },
    ],
    extras: GRILL_EXTRAS,
  },
  {
    id: "loaded-smash-fries",
    slug: "loaded-smash-fries",
    category: "sides-sharing",
    station: "cast-iron",
    nameEn: "Loaded Smash Fries",
    nameAr: "بطاطس لودد بالسماش",
    descEn:
      "Skin-on crisp fries topped with chopped smashed beef, warm cheddar sauce, seared onions, pickled jalapenos, and Krave sauce.",
    descAr:
      "بطاطس مقرمشة بقشرها عليها بيف سماش مفروم، صوص شيدر سخن، بصل مكرمل، هالبينو، وصوص كريف.",
    pricePiasters: 22_500,
    kcal: 640,
    specEn: "320g · Popular",
    specAr: "320 جم · الأكثر طلبا",
    image: "/images/dish-loaded-fries.jpg",
    tags: ["signature", "spicy"],
    allergensEn: ["Dairy"],
    allergensAr: ["ألبان"],
    requiredLabelEn: "Portion",
    requiredLabelAr: "الحجم",
    requiredOptions: FRIES_SIZE_OPTIONS,
    extras: FRIES_EXTRAS,
  },
  {
    id: "truffle-parmesan-fries",
    slug: "truffle-parmesan-fries",
    category: "sides-sharing",
    station: "cast-iron",
    nameEn: "Truffle Parmesan Fries",
    nameAr: "بطاطس ترافل وبارميزان",
    descEn:
      "Double-fried thin-cut potatoes tossed in white truffle oil, grated 24-month parmesan, cracked black pepper, and chives.",
    descAr:
      "بطاطس رفيعة مقرمشة متقلبة في زيت ترافل أبيض، جبنة بارميزان مبشورة، فلفل أسود مجروش، وبصل أخضر ناعم.",
    pricePiasters: 17_500,
    kcal: 490,
    specEn: "250g · Vegetarian",
    specAr: "250 جم · نباتي",
    image: "/images/dish-truffle-fries.jpg",
    tags: ["vegetarian"],
    allergensEn: ["Dairy"],
    allergensAr: ["ألبان"],
    requiredLabelEn: "Portion",
    requiredLabelAr: "الحجم",
    requiredOptions: FRIES_SIZE_OPTIONS,
    extras: FRIES_EXTRAS,
  },
  {
    id: "classic-skin-on-fries",
    slug: "classic-skin-on-fries",
    category: "sides-sharing",
    station: "cast-iron",
    nameEn: "Classic Skin-On Fries",
    nameAr: "بطاطس مقرمشة بقشرها",
    descEn:
      "Golden double-fried skin-on potatoes dusted with flaky sea salt and sweet smoked paprika.",
    descAr: "بطاطس دهبية مقرمشة بقشرها مع رشة ملح بحري وبابريكا مدخنة.",
    pricePiasters: 9500,
    kcal: 380,
    specEn: "220g · Gluten-Free",
    specAr: "220 جم · خالي جلوتين",
    image: "/images/dish-classic-fries.jpg",
    tags: ["vegetarian", "gluten-free"],
    allergensEn: ["None"],
    allergensAr: ["لا يوجد"],
    requiredLabelEn: "Portion",
    requiredLabelAr: "الحجم",
    requiredOptions: FRIES_SIZE_OPTIONS,
    extras: FRIES_EXTRAS,
  },
  {
    id: "house-dips-trio",
    slug: "house-dips-trio",
    category: "sides-sharing",
    station: "bar",
    nameEn: "House Dips Trio",
    nameAr: "تشكيلة 3 صوصات بيتي",
    descEn:
      "Three shareable house dips: Krave signature sauce, black truffle aioli, and whipped garlic toum.",
    descAr: "3 صوصات بيتي للشيرينج: صوص كريف، ترافل أيولي، وتومية كريمي.",
    pricePiasters: 7500,
    kcal: 290,
    specEn: "3×60ml · Sharing",
    specAr: "3×60 مل · للمشاركة",
    image: "/images/dish-dips-trio.jpg",
    tags: ["vegetarian", "gluten-free", "sharing"],
    allergensEn: ["Egg", "Mustard"],
    allergensAr: ["بيض", "خردل"],
    requiredLabelEn: "Serving Style",
    requiredLabelAr: "طريقة التقديم",
    requiredOptions: [
      { id: "trio-classic", labelEn: "Standard Trio", labelAr: "التشكيلة الكلاسيك", deltaPiasters: 0 },
    ],
    extras: [],
  },
  {
    id: "squad-sharing-box",
    slug: "squad-sharing-box",
    category: "sides-sharing",
    station: "cast-iron",
    nameEn: "Krave Table Feast",
    nameAr: "سفرة كريف للترابيزة",
    descEn:
      "Made for sharing: one Double Smash burger, one fresh pepperoni pizza, skin-on fries, garlic aioli dip, and a chilled sparkling lemon mint.",
    descAr:
      "معمولة للشيرينج على الترابيزة: دبل سماش برجر، بيتزا بيبروني، بطاطس مقرمشة بقشرها، صوص توم أيولي، وليمون نعناع فوار.",
    pricePiasters: 74_500,
    kcal: 1920,
    specEn: "Serves 2–3 · Burger + Pizza + Fries",
    specAr: "تكفي 2–3 أفراد · برجر + بيتزا + بطاطس",
    image: "/images/krave-table-feast-combo.jpg",
    tags: ["sharing", "signature"],
    allergensEn: ["Gluten", "Dairy", "Egg"],
    allergensAr: ["جلوتين", "ألبان", "بيض"],
    requiredLabelEn: "Pizza Choice",
    requiredLabelAr: "اختيار البيتزا",
    requiredOptions: [
      { id: "pepperoni-feast", labelEn: "Hot Honey Pepperoni", labelAr: "بيبروني بالعسل الحراق", deltaPiasters: 0 },
      { id: "margherita-feast", labelEn: "Artisan Margherita", labelAr: "مارجريتا أصلية", deltaPiasters: 0 },
    ],
    extras: [
      { id: "extra-double-smash", labelEn: "Add Second Double Smash", labelAr: "إضافة دبل سماش تاني", deltaPiasters: 24_500 },
      { id: "add-2-drinks", labelEn: "Add 2 Chilled Drinks", labelAr: "إضافة مشروبين ساقعين", deltaPiasters: 9500 },
    ],
  },
  {
    id: "mineral-water",
    slug: "mineral-water",
    category: "drinks-hot-pies",
    station: "bar",
    nameEn: "Chilled Mineral Water",
    nameAr: "مياه معدنية ساقعة",
    descEn:
      "Crisp chilled glass-bottled mineral water served with clear ice and a fresh lemon wheel. Choose still or sparkling.",
    descAr:
      "زجاجة مياه معدنية ساقعة تقدم مع تلج صافي وشريحة ليمون فريش، اختار عادية أو فوارة.",
    pricePiasters: 3500,
    kcal: 0,
    specEn: "500ml · Still or Sparkling",
    specAr: "500 مل · عادية أو فوارة",
    image: "/images/dish-mineral-water.jpg",
    tags: ["vegetarian", "gluten-free", "keto"],
    allergensEn: ["None"],
    allergensAr: ["لا يوجد"],
    requiredLabelEn: "Water Type",
    requiredLabelAr: "النوع",
    requiredOptions: [
      { id: "still-water", labelEn: "Still Mineral Water", labelAr: "مياه معدنية عادية", deltaPiasters: 0 },
      { id: "sparkling-water", labelEn: "Sparkling Mineral Water", labelAr: "مياه فوارة", deltaPiasters: 2500 },
    ],
    extras: [],
  },
  {
    id: "v7-lemon-mint",
    slug: "v7-lemon-mint",
    category: "drinks-hot-pies",
    station: "bar",
    nameEn: "V7 Sparkling Lemon Mint",
    nameAr: "V7 ليمون نعناع فوار",
    descEn:
      "Chilled Egyptian V7 sparkling lemon-mint soda poured over clear ice with fresh garden mint and a lemon wheel.",
    descAr:
      "صودا V7 المصرية ليمون بالنعناع ساقعة مع تلج صافي وورق نعناع فريش وشريحة ليمون.",
    pricePiasters: 5500,
    kcal: 115,
    specEn: "350ml · Chilled",
    specAr: "350 مل · ساقع",
    image: "/images/dish-lemon-mint.jpg",
    tags: ["vegetarian", "gluten-free"],
    allergensEn: ["None"],
    allergensAr: ["لا يوجد"],
    requiredLabelEn: "Ice",
    requiredLabelAr: "التلج",
    requiredOptions: DRINK_ICE_OPTIONS,
    extras: [],
  },
  {
    id: "v-cola",
    slug: "v-cola",
    category: "drinks-hot-pies",
    station: "bar",
    nameEn: "V-Cola / V-Diet Cola",
    nameAr: "V-Cola / V-Diet كولا",
    descEn:
      "Chilled 300ml Egyptian V-Cola or zero-sugar V-Diet Cola served over cracked ice with fresh lime.",
    descAr:
      "V-Cola المصرية أو V-Diet زيرو سكر ساقعة 300 مل مع تلج وشريحة ليمون فريش.",
    pricePiasters: 5000,
    kcal: 125,
    specEn: "300ml · Classic or Diet",
    specAr: "300 مل · عادي أو دايت",
    image: "/images/dish-cola-lime.jpg",
    tags: ["vegetarian", "gluten-free"],
    allergensEn: ["None"],
    allergensAr: ["لا يوجد"],
    requiredLabelEn: "Variant",
    requiredLabelAr: "النوع",
    requiredOptions: [
      { id: "classic-cola", labelEn: "V-Cola Classic", labelAr: "V-Cola كلاسيك", deltaPiasters: 0 },
      { id: "diet-cola", labelEn: "V-Diet Zero Sugar", labelAr: "V-Diet زيرو سكر", deltaPiasters: 0 },
    ],
    extras: [],
  },
  {
    id: "sparkling-karkadeh-mint",
    slug: "sparkling-karkadeh-mint",
    category: "drinks-hot-pies",
    station: "bar",
    nameEn: "Sparkling Iced Karkadeh Mint",
    nameAr: "كركديه فوار بالنعناع",
    descEn:
      "Cold-steeped Aswan hibiscus topped with sparkling water, fresh garden mint, and clear ice.",
    descAr: "كركديه أسواني منقوع على البارد مع صودا فوارة، نعناع فريش، وتلج.",
    pricePiasters: 8500,
    kcal: 95,
    specEn: "350ml · House Craft",
    specAr: "350 مل · تحضير بيتي",
    image: "/images/dish-karkadeh-mint.jpg",
    tags: ["signature", "vegetarian", "gluten-free"],
    allergensEn: ["None"],
    allergensAr: ["لا يوجد"],
    requiredLabelEn: "Ice",
    requiredLabelAr: "التلج",
    requiredOptions: DRINK_ICE_OPTIONS,
    extras: [],
  },
  ...HOT_DRINKS_AND_SWEETS_DISHES,
];
