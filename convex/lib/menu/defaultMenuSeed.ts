/** Initial Krave bilingual menu catalog definitions used by the one-time database seeder. */
export type SeedCategory =
  | "smash-burgers"
  | "stone-deck-pizza"
  | "charcoal-grill-bowls"
  | "sides-sharing"
  | "drinks-hot-pies"
  | "hot-drinks"
  | "desserts";

export type SeedStation = "cast-iron" | "stone-oven" | "oak-charcoal" | "bar";

export type SeedTag =
  | "signature"
  | "spicy"
  | "charcoal"
  | "vegetarian"
  | "keto"
  | "high-protein"
  | "gluten-free"
  | "sharing";

export interface SeedModifier {
  readonly id: string;
  readonly labelEn: string;
  readonly labelAr: string;
  readonly deltaPiasters: number;
}

export interface SeedMenuDish {
  readonly dishId: string;
  readonly slug: string;
  readonly category: SeedCategory;
  readonly station: SeedStation;
  readonly nameEn: string;
  readonly nameAr: string;
  readonly descEn: string;
  readonly descAr: string;
  readonly pricePiasters: number;
  readonly kcal: number;
  readonly specEn: string;
  readonly specAr: string;
  readonly imageUrl: string;
  readonly tags: Array<SeedTag>;
  readonly allergensEn: Array<string>;
  readonly allergensAr: Array<string>;
  readonly requiredLabelEn: string;
  readonly requiredLabelAr: string;
  readonly requiredOptions: Array<SeedModifier>;
  readonly extras: Array<SeedModifier>;
}

const BURGER_SEAR: Array<SeedModifier> = [
  { id: "double-200g", labelEn: "Double Smash (200g)", labelAr: "دبل سماش (200 جم)", deltaPiasters: 0 },
  { id: "triple-300g", labelEn: "Triple Smash (300g)", labelAr: "تريبل سماش (300 جم)", deltaPiasters: 9500 },
];
const BURGER_EXTRAS: Array<SeedModifier> = [
  { id: "smoked-cheddar", labelEn: "Aged Smoked Cheddar", labelAr: "شيدر مدخن", deltaPiasters: 5000 },
  { id: "charred-jalapeno", labelEn: "Charred Jalapeno", labelAr: "هالبينو مشوي", deltaPiasters: 3000 },
  { id: "beef-bacon", labelEn: "Smoky Beef Bacon", labelAr: "بيف بيكون مدخن", deltaPiasters: 6500 },
];
const PIZZA_CRUST: Array<SeedModifier> = [
  { id: "stone-classic", labelEn: "48h Sourdough Crust", labelAr: "عجينة 48 ساعة", deltaPiasters: 0 },
  { id: "thin-crisp", labelEn: "Extra Crisp Thin", labelAr: "رفيعة مقرمشة زيادة", deltaPiasters: 0 },
];
const PIZZA_EXTRAS: Array<SeedModifier> = [
  { id: "hot-honey-drizzle", labelEn: "Extra Wild Hot Honey", labelAr: "عسل فلفل حار زيادة", deltaPiasters: 4000 },
  { id: "buffalo-mozzarella", labelEn: "Fresh Buffalo Mozzarella", labelAr: "موتزاريلا بافلو فريش", deltaPiasters: 7500 },
  { id: "truffle-dip", labelEn: "Side Truffle Aioli Dip", labelAr: "صوص ترافل أيولي جانبي", deltaPiasters: 4500 },
];
const GRILL_SIDES: Array<SeedModifier> = [
  { id: "saffron-rice", labelEn: "Saffron Basmati Rice", labelAr: "رز بسمتي بالزعفران", deltaPiasters: 0 },
  { id: "baladi-pita", labelEn: "Charred Baladi Pita & Greens", labelAr: "عيش بلدي مشوي وخضار", deltaPiasters: 0 },
];
const GRILL_EXTRAS: Array<SeedModifier> = [
  { id: "extra-skewer", labelEn: "Add 1 Charcoal Skewer", labelAr: "سيخ مشوي زيادة", deltaPiasters: 11_500 },
  { id: "extra-tahina", labelEn: "Stone-Ground Tahina", labelAr: "طحينة بلدي زيادة", deltaPiasters: 3000 },
];
const FRIES_SIZES: Array<SeedModifier> = [
  { id: "regular", labelEn: "Regular Bowl", labelAr: "حجم عادي", deltaPiasters: 0 },
  { id: "table-share", labelEn: "Table Share Size", labelAr: "حجم كبير للترابيزة", deltaPiasters: 6500 },
];
const FRIES_EXTRAS: Array<SeedModifier> = [
  { id: "krave-sauce", labelEn: "Krave House Sauce", labelAr: "صوص كريف البيتي", deltaPiasters: 3000 },
  { id: "warm-cheddar", labelEn: "Warm Cheddar Pour", labelAr: "صوص شيدر سخن", deltaPiasters: 4500 },
];
const DRINK_ICE: Array<SeedModifier> = [
  { id: "crisp-ice", labelEn: "Over Clear Ice", labelAr: "بالتلج الفريش", deltaPiasters: 0 },
  { id: "light-ice", labelEn: "Light Ice", labelAr: "تلج خفيف", deltaPiasters: 0 },
];
const PIE_FILLINGS: Array<SeedModifier> = [
  { id: "spiced-apple", labelEn: "Cinnamon Spiced Apple", labelAr: "تفاح مكرمل بالقرفة", deltaPiasters: 0 },
  { id: "nutella-kunafa", labelEn: "Warm Nutella & Toasted Kunafa", labelAr: "نوتيلا سايحة وكنافة محمصة", deltaPiasters: 3000 },
];

export const DEFAULT_MENU_SEED: ReadonlyArray<SeedMenuDish> = [
  {
    dishId: "double-smash-burger", slug: "double-smash-burger", category: "smash-burgers", station: "cast-iron",
    nameEn: "Double Smash", nameAr: "دبل سماش",
    descEn: "Two seared prime beef patties, melted American cheddar, house pickles, seared onions, and Krave sauce on a toasted potato roll.",
    descAr: "قطعتين بيف سماش على الجريل، شيدر أمريكي سايحة، خيار مخلل، بصل مكرمل، وصوص كريف في عيش بطاطس محمص.",
    pricePiasters: 27_500, kcal: 740, specEn: "200g beef · 740 kcal", specAr: "200 جم بيف · 740 سعرة",
    imageUrl: "/images/dish-smoked-smash.jpg", tags: ["signature"], allergensEn: ["Gluten", "Dairy", "Mustard"], allergensAr: ["جلوتين", "ألبان", "خردل"],
    requiredLabelEn: "Patty Stack", requiredLabelAr: "حجم اللحم", requiredOptions: BURGER_SEAR, extras: BURGER_EXTRAS,
  },
  {
    dishId: "truffle-swiss-burger", slug: "truffle-swiss-burger", category: "smash-burgers", station: "cast-iron",
    nameEn: "Truffle Swiss", nameAr: "ترافل سويس",
    descEn: "Double smashed beef, roasted portobello mushrooms, melted Swiss Emmental, caramelized onions, and black truffle aioli.",
    descAr: "دبل بيف سماش، مشروم بورتوبيلو مشوي، جبنة إمنتال سويسرية سايحة، بصل مكرمل، وصوص ترافل أيولي.",
    pricePiasters: 32_500, kcal: 810, specEn: "200g beef · 810 kcal", specAr: "200 جم بيف · 810 سعرة",
    imageUrl: "/images/dish-truffle-swiss.jpg", tags: ["signature"], allergensEn: ["Gluten", "Dairy", "Egg"], allergensAr: ["جلوتين", "ألبان", "بيض"],
    requiredLabelEn: "Patty Stack", requiredLabelAr: "حجم اللحم", requiredOptions: BURGER_SEAR, extras: BURGER_EXTRAS,
  },
  {
    dishId: "blazing-jalapeno-burger", slug: "blazing-jalapeno-burger", category: "smash-burgers", station: "cast-iron",
    nameEn: "Blazing Jalapeno", nameAr: "هالبينو حراق",
    descEn: "Double smashed beef, charred pickled jalapenos, melted pepper jack, crispy shallots, and roasted chili glaze.",
    descAr: "دبل بيف سماش، هالبينو مشوي، جبنة بيبر جاك سايحة، بصل مقرمش، وصوص فلفل مشوي.",
    pricePiasters: 29_500, kcal: 770, specEn: "200g beef · Spicy", specAr: "200 جم بيف · سبايسي",
    imageUrl: "/images/dish-jalapeno-burger.jpg", tags: ["spicy"], allergensEn: ["Gluten", "Dairy"], allergensAr: ["جلوتين", "ألبان"],
    requiredLabelEn: "Patty Stack", requiredLabelAr: "حجم اللحم", requiredOptions: BURGER_SEAR, extras: BURGER_EXTRAS,
  },
  {
    dishId: "nashville-hot-chicken-burger", slug: "nashville-hot-chicken-burger", category: "smash-burgers", station: "cast-iron",
    nameEn: "Fire-Crisp Chicken Burger", nameAr: "تشيكن برجر مقرمش",
    descEn: "Buttermilk-brined crispy chicken thigh, melted American cheddar, crisp slaw, dill pickles, and spiced Krave sauce.",
    descAr: "ورك فراخ مقرمش متبل باللبن الرايب، شيدر أمريكي سايحة، كول سلو فريش، خيار مخلل، وصوص كريف سبايسي.",
    pricePiasters: 26_500, kcal: 690, specEn: "180g thigh · Spicy", specAr: "180 جم فراخ · سبايسي",
    imageUrl: "/images/dish-chicken-burger.jpg", tags: ["spicy", "high-protein"], allergensEn: ["Gluten", "Dairy", "Egg"], allergensAr: ["جلوتين", "ألبان", "بيض"],
    requiredLabelEn: "Heat Level", requiredLabelAr: "درجة الشطة",
    requiredOptions: [
      { id: "mild-ember", labelEn: "Warm Mild", labelAr: "خفيف دافي", deltaPiasters: 0 },
      { id: "cairo-hot", labelEn: "Fiery Hot", labelAr: "حراق زيادة", deltaPiasters: 0 },
    ],
    extras: BURGER_EXTRAS,
  },
  {
    dishId: "keto-lettuce-wrap-smash", slug: "keto-lettuce-wrap-smash", category: "smash-burgers", station: "cast-iron",
    nameEn: "Keto Lettuce-Wrap Smash", nameAr: "سماش كيتو ملفوف في الخس",
    descEn: "Double smashed beef, sharp cheddar, vine tomato, dill pickles, and sugar-free Krave sauce wrapped in crisp iceberg lettuce.",
    descAr: "دبل بيف سماش، جبنة شيدر، طماطم فريش، خيار مخلل، وصوص كريف من غير سكر، ملفوف في خس آيسبرج مقرمش.",
    pricePiasters: 26_500, kcal: 510, specEn: "6g net carbs · Keto", specAr: "6 جم كارب · كيتو",
    imageUrl: "/images/dish-keto-smash.jpg", tags: ["keto", "high-protein", "gluten-free"], allergensEn: ["Dairy"], allergensAr: ["ألبان"],
    requiredLabelEn: "Patty Stack", requiredLabelAr: "حجم اللحم", requiredOptions: BURGER_SEAR, extras: BURGER_EXTRAS,
  },
  {
    dishId: "smoky-brisket-smash", slug: "smoky-brisket-smash", category: "smash-burgers", station: "cast-iron",
    nameEn: "Smoky Brisket Smash", nameAr: "سموكي بريسكت سماش",
    descEn: "Two smashed beef patties, smoked gouda, thin-sliced smoked beef brisket, crispy onion strings, and dark BBQ glaze on a toasted brioche bun.",
    descAr: "قطعتين بيف سماش، جبنة جودا مدخنة سايحة، شرايح بريسكت بيف مدخن رفيعة، بصل حلقات مقرمش، وصوص باربكيو غامق في عيش بريوش محمص.",
    pricePiasters: 34_500, kcal: 880, specEn: "200g beef · 880 kcal", specAr: "200 جم بيف · 880 سعرة",
    imageUrl: "/images/dish-brisket-smash.jpg", tags: ["signature", "high-protein"], allergensEn: ["Gluten", "Dairy", "Egg"], allergensAr: ["جلوتين", "ألبان", "بيض"],
    requiredLabelEn: "Patty Stack", requiredLabelAr: "حجم اللحم", requiredOptions: BURGER_SEAR,
    extras: [
      { id: "extra-brisket", labelEn: "Extra Smoked Brisket", labelAr: "بريسكيت مدخن زيادة", deltaPiasters: 8500 },
      { id: "charred-jalapeno", labelEn: "Charred Jalapeno", labelAr: "هالبينو مشوي", deltaPiasters: 3000 },
      { id: "beef-bacon", labelEn: "Smoky Beef Bacon", labelAr: "بيف بيكون مدخن", deltaPiasters: 6500 },
    ],
  },
  {
    dishId: "artisan-margherita-pizza", slug: "artisan-margherita-pizza", category: "stone-deck-pizza", station: "stone-oven",
    nameEn: "Artisan Margherita", nameAr: "مارجريتا أصلية",
    descEn: "48-hour fermented dough, crushed San Marzano tomatoes, fresh buffalo mozzarella, sweet basil, and cold-pressed olive oil.",
    descAr: "عجينة متخمرة 48 ساعة، صلصة طماطم سان مارزانو، موتزاريلا بافلو فريش، ريحان أخضر، وزيت زيتون بكر.",
    pricePiasters: 29_500, kcal: 780, specEn: "30cm · Vegetarian", specAr: "30 سم · نباتي",
    imageUrl: "/images/dish-margherita-pizza.jpg", tags: ["vegetarian"], allergensEn: ["Gluten", "Dairy"], allergensAr: ["جلوتين", "ألبان"],
    requiredLabelEn: "Crust Style", requiredLabelAr: "نوع العجينة", requiredOptions: PIZZA_CRUST, extras: PIZZA_EXTRAS,
  },
  {
    dishId: "hot-honey-pepperoni-pizza", slug: "hot-honey-pepperoni-pizza", category: "stone-deck-pizza", station: "stone-oven",
    nameEn: "Hot Honey Double Pepperoni", nameAr: "دبل بيبروني بالعسل الحراق",
    descEn: "Stone-baked crust, double cupped beef pepperoni, fior di latte mozzarella, crushed chili flakes, and wildflower hot honey.",
    descAr: "عجينة رقيقة مقرمشة، دبل بيبروني بيف، موتزاريلا فريش، شطة مجروشة، ورشة عسل نحل حراق.",
    pricePiasters: 37_500, kcal: 960, specEn: "30cm · Popular · Spicy", specAr: "30 سم · الأكثر طلبا · سبايسي",
    imageUrl: "/images/dish-hot-honey-pizza.jpg", tags: ["signature", "spicy"], allergensEn: ["Gluten", "Dairy"], allergensAr: ["جلوتين", "ألبان"],
    requiredLabelEn: "Crust Style", requiredLabelAr: "نوع العجينة", requiredOptions: PIZZA_CRUST, extras: PIZZA_EXTRAS,
  },
  {
    dishId: "chicken-ranch-supreme-pizza", slug: "chicken-ranch-supreme-pizza", category: "stone-deck-pizza", station: "stone-oven",
    nameEn: "Chicken Ranch Supreme", nameAr: "تشيكن رانش سوبريم",
    descEn: "Stone-baked crust, flame-grilled chicken breast, smoky beef bacon, melted mozzarella, roasted sweet corn, and buttermilk ranch.",
    descAr: "عجينة رقيقة مقرمشة، صدور فراخ مشوية، بيف بيكون مدخن، موتزاريلا سايحة، ذرة مشوية، وصوص رانش بيتي.",
    pricePiasters: 36_500, kcal: 930, specEn: "30cm · High-Protein", specAr: "30 سم · بروتين عالي",
    imageUrl: "/images/dish-chicken-ranch-pizza.jpg", tags: ["high-protein"], allergensEn: ["Gluten", "Dairy"], allergensAr: ["جلوتين", "ألبان"],
    requiredLabelEn: "Crust Style", requiredLabelAr: "نوع العجينة", requiredOptions: PIZZA_CRUST, extras: PIZZA_EXTRAS,
  },
  {
    dishId: "charcoal-kofta-platter", slug: "charcoal-kofta-platter", category: "charcoal-grill-bowls", station: "oak-charcoal",
    nameEn: "Charcoal Kofta Platter", nameAr: "طبق كفتة على الفحم",
    descEn: "Three hand-minced beef and lamb kofta skewers over live charcoal, charred tomato, sumac-parsley onion, warm baladi pita, and tahina.",
    descAr: "3 أسياخ كفتة لحم وضاني مشوية على الفحم، طماطم مشوية، بصل بالسماق والبقدونس، عيش بلدي سخن، وطحينة.",
    pricePiasters: 38_500, kcal: 820, specEn: "270g · 3 skewers", specAr: "270 جم · 3 أسياخ",
    imageUrl: "/images/dish-charcoal-kofta.jpg", tags: ["signature", "charcoal", "high-protein"], allergensEn: ["Sesame", "Gluten"], allergensAr: ["سمسم", "جلوتين"],
    requiredLabelEn: "Served With", requiredLabelAr: "التقديم مع", requiredOptions: GRILL_SIDES, extras: GRILL_EXTRAS,
  },
  {
    dishId: "herb-shish-tawook", slug: "herb-shish-tawook", category: "charcoal-grill-bowls", station: "oak-charcoal",
    nameEn: "Herb Shish Tawook", nameAr: "شيش طاووق بالأعشاب",
    descEn: "Yogurt, garlic, and lemon-marinated chicken thigh skewers seared over charcoal with blistered peppers, warm pita, and whipped toum.",
    descAr: "أسياخ أوراك فراخ متبلة بالزبادي والتوم والليمون ومشوية على الفحم، مع فلفل ألوان مشوي، عيش سخن، وتومية.",
    pricePiasters: 32_500, kcal: 690, specEn: "250g · Charcoal Grill", specAr: "250 جم · على الفحم",
    imageUrl: "/images/dish-shish-tawook.jpg", tags: ["charcoal", "high-protein"], allergensEn: ["Dairy", "Gluten"], allergensAr: ["ألبان", "جلوتين"],
    requiredLabelEn: "Served With", requiredLabelAr: "التقديم مع", requiredOptions: GRILL_SIDES, extras: GRILL_EXTRAS,
  },
  {
    dishId: "high-protein-chicken-bowl", slug: "high-protein-chicken-bowl", category: "charcoal-grill-bowls", station: "oak-charcoal",
    nameEn: "High-Protein Grilled Chicken Bowl", nameAr: "بول فراخ مشوية بالبروتين",
    descEn: "Charcoal-grilled chicken breast over steamed basmati and quinoa, roasted broccoli, cherry tomatoes, avocado, and lemon-herb dressing.",
    descAr: "صدور فراخ مشوية على الفحم مع رز بسمتي وكينوا، بروكلي مشوي، طماطم شيري، أفوكادو، ودريسينج ليمون وأعشاب.",
    pricePiasters: 31_500, kcal: 560, specEn: "48g protein · Gluten-Free", specAr: "48 جم بروتين · خالي جلوتين",
    imageUrl: "/images/dish-chicken-bowl.jpg", tags: ["charcoal", "high-protein", "gluten-free"], allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Bowl Base", requiredLabelAr: "أساس البول",
    requiredOptions: [
      { id: "basmati-quinoa", labelEn: "Basmati & Quinoa", labelAr: "بسمتي وكينوا", deltaPiasters: 0 },
      { id: "roasted-greens", labelEn: "All Greens (Low-Carb)", labelAr: "خضار مشوي (لو كارب)", deltaPiasters: 0 },
    ],
    extras: GRILL_EXTRAS,
  },
  {
    dishId: "loaded-smash-fries", slug: "loaded-smash-fries", category: "sides-sharing", station: "cast-iron",
    nameEn: "Loaded Smash Fries", nameAr: "بطاطس لودد بالسماش",
    descEn: "Skin-on crisp fries topped with chopped smashed beef, warm cheddar sauce, seared onions, pickled jalapenos, and Krave sauce.",
    descAr: "بطاطس مقرمشة بقشرها عليها بيف سماش مفروم، صوص شيدر سخن، بصل مكرمل، هالبينو، وصوص كريف.",
    pricePiasters: 22_500, kcal: 640, specEn: "320g · Popular", specAr: "320 جم · الأكثر طلبا",
    imageUrl: "/images/dish-loaded-fries.jpg", tags: ["signature", "spicy"], allergensEn: ["Dairy"], allergensAr: ["ألبان"],
    requiredLabelEn: "Portion", requiredLabelAr: "الحجم", requiredOptions: FRIES_SIZES, extras: FRIES_EXTRAS,
  },
  {
    dishId: "truffle-parmesan-fries", slug: "truffle-parmesan-fries", category: "sides-sharing", station: "cast-iron",
    nameEn: "Truffle Parmesan Fries", nameAr: "بطاطس ترافل وبارميزان",
    descEn: "Double-fried thin-cut potatoes tossed in white truffle oil, grated 24-month parmesan, cracked black pepper, and chives.",
    descAr: "بطاطس رفيعة مقرمشة متقلبة في زيت ترافل أبيض، جبنة بارميزان مبشورة، فلفل أسود مجروش، وبصل أخضر ناعم.",
    pricePiasters: 17_500, kcal: 490, specEn: "250g · Vegetarian", specAr: "250 جم · نباتي",
    imageUrl: "/images/dish-truffle-fries.jpg", tags: ["vegetarian"], allergensEn: ["Dairy"], allergensAr: ["ألبان"],
    requiredLabelEn: "Portion", requiredLabelAr: "الحجم", requiredOptions: FRIES_SIZES, extras: FRIES_EXTRAS,
  },
  {
    dishId: "classic-skin-on-fries", slug: "classic-skin-on-fries", category: "sides-sharing", station: "cast-iron",
    nameEn: "Classic Skin-On Fries", nameAr: "بطاطس مقرمشة بقشرها",
    descEn: "Golden double-fried skin-on potatoes dusted with flaky sea salt and sweet smoked paprika.",
    descAr: "بطاطس دهبية مقرمشة بقشرها مع رشة ملح بحري وبابريكا مدخنة.",
    pricePiasters: 9500, kcal: 380, specEn: "220g · Gluten-Free", specAr: "220 جم · خالي جلوتين",
    imageUrl: "/images/dish-classic-fries.jpg", tags: ["vegetarian", "gluten-free"], allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Portion", requiredLabelAr: "الحجم", requiredOptions: FRIES_SIZES, extras: FRIES_EXTRAS,
  },
  {
    dishId: "house-dips-trio", slug: "house-dips-trio", category: "sides-sharing", station: "bar",
    nameEn: "House Dips Trio", nameAr: "تشكيلة 3 صوصات بيتي",
    descEn: "Three shareable house dips: Krave signature sauce, black truffle aioli, and whipped garlic toum.",
    descAr: "3 صوصات بيتي للشيرينج: صوص كريف، ترافل أيولي، وتومية كريمي.",
    pricePiasters: 7500, kcal: 290, specEn: "3×60ml · Sharing", specAr: "3×60 مل · للمشاركة",
    imageUrl: "/images/dish-dips-trio.jpg", tags: ["vegetarian", "gluten-free", "sharing"], allergensEn: ["Egg", "Mustard"], allergensAr: ["بيض", "خردل"],
    requiredLabelEn: "Serving Style", requiredLabelAr: "طريقة التقديم",
    requiredOptions: [{ id: "trio-classic", labelEn: "Standard Trio", labelAr: "التشكيلة الكلاسيك", deltaPiasters: 0 }],
    extras: [],
  },
  {
    dishId: "squad-sharing-box", slug: "squad-sharing-box", category: "sides-sharing", station: "cast-iron",
    nameEn: "Krave Table Feast", nameAr: "سفرة كريف للترابيزة",
    descEn: "Made for sharing: one Double Smash burger, one fresh pepperoni pizza, skin-on fries, garlic aioli dip, and a chilled sparkling lemon mint.",
    descAr: "معمولة للشيرينج على الترابيزة: دبل سماش برجر، بيتزا بيبروني، بطاطس مقرمشة بقشرها، صوص توم أيولي، وليمون نعناع فوار.",
    pricePiasters: 74_500, kcal: 1920, specEn: "Serves 2–3 · Burger + Pizza + Fries", specAr: "تكفي 2–3 أفراد · برجر + بيتزا + بطاطس",
    imageUrl: "/images/krave-table-feast-combo.jpg", tags: ["sharing", "signature"], allergensEn: ["Gluten", "Dairy", "Egg"], allergensAr: ["جلوتين", "ألبان", "بيض"],
    requiredLabelEn: "Pizza Choice", requiredLabelAr: "اختيار البيتزا",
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
    dishId: "mineral-water", slug: "mineral-water", category: "drinks-hot-pies", station: "bar",
    nameEn: "Chilled Mineral Water", nameAr: "مياه معدنية ساقعة",
    descEn: "Crisp chilled glass-bottled mineral water served with clear ice and a fresh lemon wheel. Choose still or sparkling.",
    descAr: "زجاجة مياه معدنية ساقعة تقدم مع تلج صافي وشريحة ليمون فريش، اختار عادية أو فوارة.",
    pricePiasters: 3500, kcal: 0, specEn: "500ml · Still or Sparkling", specAr: "500 مل · عادية أو فوارة",
    imageUrl: "/images/dish-mineral-water.jpg", tags: ["vegetarian", "gluten-free", "keto"], allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Water Type", requiredLabelAr: "النوع",
    requiredOptions: [
      { id: "still-water", labelEn: "Still Mineral Water", labelAr: "مياه معدنية عادية", deltaPiasters: 0 },
      { id: "sparkling-water", labelEn: "Sparkling Mineral Water", labelAr: "مياه فوارة", deltaPiasters: 2500 },
    ],
    extras: [],
  },
  {
    dishId: "v7-lemon-mint", slug: "v7-lemon-mint", category: "drinks-hot-pies", station: "bar",
    nameEn: "V7 Sparkling Lemon Mint", nameAr: "V7 ليمون نعناع فوار",
    descEn: "Chilled Egyptian V7 sparkling lemon-mint soda poured over clear ice with fresh garden mint and a lemon wheel.",
    descAr: "صودا V7 المصرية ليمون بالنعناع ساقعة مع تلج صافي وورق نعناع فريش وشريحة ليمون.",
    pricePiasters: 5500, kcal: 115, specEn: "350ml · Chilled", specAr: "350 مل · ساقع",
    imageUrl: "/images/dish-lemon-mint.jpg", tags: ["vegetarian", "gluten-free"], allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Ice", requiredLabelAr: "التلج", requiredOptions: DRINK_ICE, extras: [],
  },
  {
    dishId: "v-cola", slug: "v-cola", category: "drinks-hot-pies", station: "bar",
    nameEn: "V-Cola / V-Diet Cola", nameAr: "V-Cola / V-Diet كولا",
    descEn: "Chilled 300ml Egyptian V-Cola or zero-sugar V-Diet Cola served over cracked ice with fresh lime.",
    descAr: "V-Cola المصرية أو V-Diet زيرو سكر ساقعة 300 مل مع تلج وشريحة ليمون فريش.",
    pricePiasters: 5000, kcal: 125, specEn: "300ml · Classic or Diet", specAr: "300 مل · عادي أو دايت",
    imageUrl: "/images/dish-cola-lime.jpg", tags: ["vegetarian", "gluten-free"], allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Variant", requiredLabelAr: "النوع",
    requiredOptions: [
      { id: "classic-cola", labelEn: "V-Cola Classic", labelAr: "V-Cola كلاسيك", deltaPiasters: 0 },
      { id: "diet-cola", labelEn: "V-Diet Zero Sugar", labelAr: "V-Diet زيرو سكر", deltaPiasters: 0 },
    ],
    extras: [],
  },
  {
    dishId: "sparkling-karkadeh-mint", slug: "sparkling-karkadeh-mint", category: "drinks-hot-pies", station: "bar",
    nameEn: "Sparkling Iced Karkadeh Mint", nameAr: "كركديه فوار بالنعناع",
    descEn: "Cold-steeped Aswan hibiscus topped with sparkling water, fresh garden mint, and clear ice.",
    descAr: "كركديه أسواني منقوع على البارد مع صودا فوارة، نعناع فريش، وتلج.",
    pricePiasters: 8500, kcal: 95, specEn: "350ml · House Craft", specAr: "350 مل · تحضير بيتي",
    imageUrl: "/images/dish-karkadeh-mint.jpg", tags: ["signature", "vegetarian", "gluten-free"], allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Ice", requiredLabelAr: "التلج", requiredOptions: DRINK_ICE, extras: [],
  },
  {
    dishId: "specialty-flat-white", slug: "specialty-flat-white", category: "hot-drinks", station: "bar",
    nameEn: "Specialty Espresso / Flat White", nameAr: "اسبريسو / فلات وايت مختص",
    descEn: "Double-shot medium-dark specialty roast pulled fresh at the bar with velvety microfoam. Choose Espresso, Cortado, Flat White, or Latte.",
    descAr: "دبل شوت قهوة مختصة محمصة طازة مع فوم حليب ناعم، اختار اسبريسو أو كورتادو أو فلات وايت أو لاتيه.",
    pricePiasters: 11_000, kcal: 120, specEn: "Double Shot · Fresh Roast", specAr: "دبل شوت · تحميص طازج",
    imageUrl: "/images/dish-flat-white.jpg", tags: ["signature", "vegetarian", "gluten-free"],
    allergensEn: ["Dairy (unless Espresso or Oat)"], allergensAr: ["ألبان (إلا مع الاسبريسو أو الشوفان)"],
    requiredLabelEn: "Style", requiredLabelAr: "الطريقة",
    requiredOptions: [
      { id: "flat-white", labelEn: "Flat White", labelAr: "فلات وايت", deltaPiasters: 0 },
      { id: "cortado", labelEn: "Cortado", labelAr: "كورتادو", deltaPiasters: -1000 },
      { id: "double-espresso", labelEn: "Double Espresso", labelAr: "دبل اسبريسو", deltaPiasters: -2500 },
      { id: "cafe-latte", labelEn: "Creamy Latte", labelAr: "لاتيه كريمي", deltaPiasters: 1000 },
    ],
    extras: [
      { id: "oat-milk", labelEn: "Oat Milk Upgrade", labelAr: "حليب شوفان", deltaPiasters: 3500 },
      { id: "extra-espresso-shot", labelEn: "Extra Espresso Shot", labelAr: "شوت اسبريسو زيادة", deltaPiasters: 3000 },
    ],
  },
  {
    dishId: "cardamom-turkish-coffee", slug: "cardamom-turkish-coffee", category: "hot-drinks", station: "bar",
    nameEn: "Cardamom Turkish Coffee", nameAr: "قهوة تركي بالحبهان",
    descEn: "Finely ground Egyptian dark roast simmered slowly in brass with crushed green cardamom for a thick golden crema.",
    descAr: "بن مصري محوج مطحون ناعم بيتعمل على نار هادية في الكنكة النحاس مع حبهان أخضر مطحون ووش تقيل.",
    pricePiasters: 6500, kcal: 25, specEn: "Brass Kanaka · Single or Double", specAr: "كنكة نحاس · سنجل أو دبل",
    imageUrl: "/images/dish-turkish-coffee.jpg", tags: ["vegetarian", "gluten-free", "keto"],
    allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Sugar", requiredLabelAr: "السكر",
    requiredOptions: [
      { id: "mazboot", labelEn: "Mazboot (Medium)", labelAr: "مظبوط", deltaPiasters: 0 },
      { id: "sada", labelEn: "Sada (No Sugar)", labelAr: "سادة بدون سكر", deltaPiasters: 0 },
      { id: "ariha", labelEn: "Ariha (Light Sugar)", labelAr: "على الريحة", deltaPiasters: 0 },
      { id: "ziyada", labelEn: "Ziyada (Sweet)", labelAr: "زيادة", deltaPiasters: 0 },
    ],
    extras: [{ id: "double-kanaka", labelEn: "Double Cup", labelAr: "دبل فنجان", deltaPiasters: 2500 }],
  },
  {
    dishId: "smoked-cinnamon-karak", slug: "smoked-cinnamon-karak", category: "hot-drinks", station: "bar",
    nameEn: "Smoked Cinnamon Karak Chai", nameAr: "شاي كرك بالقرفة المدخنة",
    descEn: "Strong Assam black tea slow-simmered with toasted Ceylon cinnamon, green cardamom, and silky evaporated milk.",
    descAr: "شاي أسود تقيل بيغلي على مهله مع قرفة سيلاني محمصة وحبهان وحليب مبخر كريمي.",
    pricePiasters: 8500, kcal: 165, specEn: "300ml · Spiced & Steaming", specAr: "300 مل · متبّل وسخن",
    imageUrl: "/images/dish-karak-chai.jpg", tags: ["signature", "vegetarian", "gluten-free"],
    allergensEn: ["Dairy"], allergensAr: ["ألبان"],
    requiredLabelEn: "Sweetness", requiredLabelAr: "التحلية",
    requiredOptions: [
      { id: "balanced-karak", labelEn: "House Balanced", labelAr: "مظبوط", deltaPiasters: 0 },
      { id: "less-sweet-karak", labelEn: "Lightly Sweet", labelAr: "سكر خفيف", deltaPiasters: 0 },
    ],
    extras: [{ id: "extra-cardamom", labelEn: "Extra Crushed Cardamom", labelAr: "حبهان زيادة", deltaPiasters: 1500 }],
  },
  {
    dishId: "spiced-dark-hot-chocolate", slug: "spiced-dark-hot-chocolate", category: "hot-drinks", station: "bar",
    nameEn: "Spiced Dark Hot Chocolate", nameAr: "هوت شوكليت داكن بالتوابل",
    descEn: "Rich 70% dark couverture melted into steamed whole milk with a warm pinch of cinnamon and sea salt.",
    descAr: "شوكولاتة داكنة 70% سايحة في حليب سخن مع رشة قرفة وملح بحري خفيف.",
    pricePiasters: 11_500, kcal: 290, specEn: "300ml · 70% Dark Cocoa", specAr: "300 مل · كاكاو داكن 70%",
    imageUrl: "/images/dish-hot-chocolate.jpg", tags: ["vegetarian", "gluten-free"],
    allergensEn: ["Dairy"], allergensAr: ["ألبان"],
    requiredLabelEn: "Milk", requiredLabelAr: "الحليب",
    requiredOptions: [
      { id: "whole-milk", labelEn: "Steamed Whole Milk", labelAr: "حليب كامل الدسم", deltaPiasters: 0 },
      { id: "oat-milk-hc", labelEn: "Steamed Oat Milk", labelAr: "حليب شوفان", deltaPiasters: 3500 },
    ],
    extras: [{ id: "torched-marshmallow", labelEn: "Torched Marshmallow Cap", labelAr: "مارشميلو محمص على النار", deltaPiasters: 3000 }],
  },
  {
    dishId: "fresh-mint-lemon-tea", slug: "fresh-mint-lemon-tea", category: "hot-drinks", station: "bar",
    nameEn: "Fresh Garden Mint & Lemon Tea", nameAr: "شاي نعناع فريش بالليمون",
    descEn: "Steaming Cairo glass tea steeped with fragrant fresh Maadi garden mint sprigs and a bright lemon wheel.",
    descAr: "شاي كشري أو أخضر سخن مع ورق نعناع بلدي فريش وشريحة ليمون طازة.",
    pricePiasters: 5500, kcal: 15, specEn: "300ml · Fresh Mint", specAr: "300 مل · نعناع فريش",
    imageUrl: "/images/dish-mint-tea.jpg", tags: ["vegetarian", "gluten-free", "keto"],
    allergensEn: ["None"], allergensAr: ["لا يوجد"],
    requiredLabelEn: "Tea Base", requiredLabelAr: "نوع الشاي",
    requiredOptions: [
      { id: "black-tea-mint", labelEn: "Egyptian Black Tea + Mint", labelAr: "شاي أحمر بالنعناع", deltaPiasters: 0 },
      { id: "green-tea-mint", labelEn: "Green Tea + Mint", labelAr: "شاي أخضر بالنعناع", deltaPiasters: 0 },
      { id: "herbal-mint-only", labelEn: "Pure Fresh Mint Infusion", labelAr: "نعناع فريش صافي", deltaPiasters: 0 },
    ],
    extras: [{ id: "raw-honey-side", labelEn: "Wild Honey Spoon", labelAr: "عسل نحل طبيعي", deltaPiasters: 2000 }],
  },
  {
    dishId: "hot-crispy-pie", slug: "hot-crispy-pie", category: "desserts", station: "stone-oven",
    nameEn: "Hot Crispy Turnover Pie", nameAr: "فطيرة سخنة بالآيس كريم",
    descEn: "Golden hand pie baked crisp to order with vanilla bean soft-serve. Pick spiced apple or warm Nutella kunafa.",
    descAr: "فطيرة مقرمشة بتتخبز بالطلب مع آيس كريم فانيليا، اختار تفاح بالقرفة أو نوتيلا مع كنافة.",
    pricePiasters: 14_500, kcal: 460, specEn: "Baked to order · Sweet", specAr: "بتتخبز بالطلب · حلو",
    imageUrl: "/images/dish-turnover-pie.jpg", tags: ["signature", "vegetarian"], allergensEn: ["Gluten", "Dairy", "Hazelnuts (Nutella)"], allergensAr: ["جلوتين", "ألبان", "بندق (في النوتيلا)"],
    requiredLabelEn: "Filling", requiredLabelAr: "الحشوة", requiredOptions: PIE_FILLINGS,
    extras: [{ id: "extra-soft-serve", labelEn: "Extra Vanilla Bean Scoop", labelAr: "بولة فانيليا زيادة", deltaPiasters: 4500 }],
  },
  {
    dishId: "skillet-chocolate-cookie", slug: "skillet-chocolate-cookie", category: "desserts", station: "cast-iron",
    nameEn: "Warm Skillet Cookie", nameAr: "كوكيز سخنة في الطاسة",
    descEn: "Gooey dark chocolate chunk cookie baked to order in a hot mini skillet, topped with vanilla soft-serve and flaky sea salt.",
    descAr: "كوكيز بقطع شوكولاتة داكنة سايحة بتتخبز في الطاسة وتنزل مع آيس كريم فانيليا ورشة ملح بحري.",
    pricePiasters: 17_500, kcal: 640, specEn: "Baked in Skillet · Sharing", specAr: "مخبوزة في الطاسة · للشيرينج",
    imageUrl: "/images/dish-skillet-cookie.jpg", tags: ["signature", "vegetarian", "sharing"],
    allergensEn: ["Gluten", "Dairy", "Eggs"], allergensAr: ["جلوتين", "ألبان", "بيض"],
    requiredLabelEn: "Chocolate Style", requiredLabelAr: "نوع الشوكولاتة",
    requiredOptions: [
      { id: "dark-chunk-cookie", labelEn: "70% Dark Chocolate Chunk", labelAr: "شوكولاتة داكنة 70%", deltaPiasters: 0 },
      { id: "lotus-swirl-cookie", labelEn: "Dark Choco + Caramelized Biscuit", labelAr: "شوكولاتة مع بسكوت مكرمل", deltaPiasters: 2500 },
    ],
    extras: [
      { id: "extra-vanilla-scoop-skillet", labelEn: "Extra Vanilla Scoop", labelAr: "بولة فانيليا زيادة", deltaPiasters: 4500 },
      { id: "warm-fudge-pour", labelEn: "Warm Dark Fudge Pour", labelAr: "صوص فادج دافي", deltaPiasters: 3500 },
    ],
  },
  {
    dishId: "burnt-basque-cheesecake", slug: "burnt-basque-cheesecake", category: "desserts", station: "stone-oven",
    nameEn: "Burnt Basque Cheesecake", nameAr: "سان سيباستيان تشيزكيك",
    descEn: "Deeply caramelized crust with a custardy, velvety center served alongside warm sauce.",
    descAr: "تشيزكيك سان سيباستيان بسطح مكرمل وقلب كريمي ناعم بتنزل مع صوص دافي على الجنب.",
    pricePiasters: 18_500, kcal: 520, specEn: "Caramelized · Creamy", specAr: "مكرملة · كريمي",
    imageUrl: "/images/dish-basque-cheesecake.jpg", tags: ["vegetarian", "gluten-free"],
    allergensEn: ["Dairy", "Eggs"], allergensAr: ["ألبان", "بيض"],
    requiredLabelEn: "Warm Sauce", requiredLabelAr: "الصوص الدافي",
    requiredOptions: [
      { id: "dark-choco-ganache", labelEn: "Warm Dark Chocolate Ganache", labelAr: "جاناش شوكولاتة داكنة", deltaPiasters: 0 },
      { id: "salted-caramel-drizzle", labelEn: "Burnt Salted Caramel", labelAr: "كراميل مملح دافي", deltaPiasters: 0 },
      { id: "plain-classic-basque", labelEn: "Classic Plain (No Sauce)", labelAr: "سادة بدون صوص", deltaPiasters: 0 },
    ],
    extras: [{ id: "roasted-pistachio-dust", labelEn: "Crushed Roasted Pistachio", labelAr: "فستق مجروش", deltaPiasters: 4000 }],
  },
  {
    dishId: "sourdough-cinnamon-knots", slug: "sourdough-cinnamon-knots", category: "desserts", station: "stone-oven",
    nameEn: "Warm Cinnamon Sugar Knots", nameAr: "ضفاير قرفة وسكر",
    descEn: "Three warm twisted dough knots baked fresh, tossed in brown-butter cinnamon sugar with whipped vanilla glaze.",
    descAr: "3 قطع عجينة طرية مخبوزة طازة ومقلبة في زبدة وقرفة وسكر مع صوص فانيليا كريمي.",
    pricePiasters: 13_500, kcal: 490, specEn: "3 Warm Knots · Fresh Baked", specAr: "3 قطع سخنة · مخبوزة طازة",
    imageUrl: "/images/dish-cinnamon-knots.jpg", tags: ["vegetarian", "sharing"],
    allergensEn: ["Gluten", "Dairy"], allergensAr: ["جلوتين", "ألبان"],
    requiredLabelEn: "Glaze Dip", requiredLabelAr: "صوص التغميس",
    requiredOptions: [
      { id: "cream-cheese-glaze", labelEn: "Whipped Cream Cheese Glaze", labelAr: "جليز جبنة كريمي بالفانيليا", deltaPiasters: 0 },
      { id: "hazelnut-choco-dip", labelEn: "Warm Hazelnut Chocolate Dip", labelAr: "صوص شوكولاتة بالبندق", deltaPiasters: 2500 },
    ],
    extras: [{ id: "extra-glaze-cup", labelEn: "Extra Glaze Cup", labelAr: "صوص زيادة", deltaPiasters: 2500 }],
  },
];
