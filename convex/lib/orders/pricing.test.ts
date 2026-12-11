import { describe, expect, it } from "vitest";
import {
  buildDefaultMenuCatalogMap,
  priceOrderItemsAgainstCatalog,
  type CatalogDishForPricing,
  type ClientOrderItemInput,
  withCurrentMenuPrices,
} from "./pricing";

const SAMPLE_CATALOG = new Map<string, CatalogDishForPricing>([
  [
    "double-smash-burger",
    {
      dishId: "double-smash-burger",
      nameEn: "Double Smash",
      nameAr: "دبل سماش",
      station: "cast-iron",
      pricePiasters: 27_500,
      soldOut: false,
      isArchived: false,
      requiredOptions: [
        {
          id: "double-200g",
          labelEn: "Double Smash (200g)",
          labelAr: "دبل سماش (200 جم)",
          deltaPiasters: 0,
        },
        {
          id: "triple-300g",
          labelEn: "Triple Smash (300g)",
          labelAr: "تريبل سماش (300 جم)",
          deltaPiasters: 9500,
        },
      ],
      extras: [
        {
          id: "smoked-cheddar",
          labelEn: "Aged Smoked Cheddar",
          labelAr: "شيدر مدخن",
          deltaPiasters: 5000,
        },
      ],
    },
  ],
  [
    "sold-out-pizza",
    {
      dishId: "sold-out-pizza",
      nameEn: "Sold Out Pizza",
      nameAr: "بيتزا خلصانة",
      station: "stone-oven",
      pricePiasters: 30_000,
      soldOut: true,
      isArchived: false,
      requiredOptions: [
        { id: "classic", labelEn: "Classic", labelAr: "كلاسيك", deltaPiasters: 0 },
      ],
      extras: [],
    },
  ],
  [
    "archived-pie",
    {
      dishId: "archived-pie",
      nameEn: "Old Pie",
      nameAr: "فطيرة قديمة",
      station: "stone-oven",
      pricePiasters: 15_000,
      soldOut: false,
      isArchived: true,
      requiredOptions: [
        { id: "apple", labelEn: "Apple", labelAr: "تفاح", deltaPiasters: 0 },
      ],
      extras: [],
    },
  ],
]);

function makeForgedItem(
  dishId: string,
  requiredId: string,
  requiredDelta: number,
): ClientOrderItemInput {
  return {
    dishId,
    nameEn: "Forged",
    nameAr: "مزور",
    quantity: 1,
    modifiersSummaryEn: "",
    modifiersSummaryAr: "",
    requiredOption: {
      id: requiredId,
      labelEn: "Forged",
      labelAr: "مزور",
      deltaPiasters: requiredDelta,
    },
    note: "",
    station: "bar",
    lineTotalPiasters: 1,
    ownerName: "Guest",
  };
}

describe("priceOrderItemsAgainstCatalog", () => {
  it("computes authoritative server-side pricing ignoring forged client lineTotalPiasters", () => {
    const forgedItems: Array<ClientOrderItemInput> = [
      {
        dishId: "double-smash-burger",
        nameEn: "Forged Name",
        nameAr: "اسم مزيف",
        quantity: 2,
        modifiersSummaryEn: "Forged",
        modifiersSummaryAr: "مزيف",
        requiredOption: {
          id: "triple-300g",
          labelEn: "Triple",
          labelAr: "تريبل",
          deltaPiasters: -20_000,
        },
        extras: [
          {
            id: "smoked-cheddar",
            labelEn: "Cheddar",
            labelAr: "شيدر",
            deltaPiasters: -5000,
          },
        ],
        note: "No pickles",
        station: "bar",
        lineTotalPiasters: 100,
        ownerName: "Ahmed",
      },
    ];

    const result = priceOrderItemsAgainstCatalog(forgedItems, SAMPLE_CATALOG);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected pricing to succeed");
    }
    // (27500 + 9500 + 5000) * 2 = 84000 piasters
    expect(result.menuTotalPiasters).toBe(84_000);
    expect(result.pricedItems[0]?.lineTotalPiasters).toBe(84_000);
    expect(result.pricedItems[0]?.nameEn).toBe("Double Smash");
    expect(result.pricedItems[0]?.station).toBe("cast-iron");
  });

  it("rejects sold-out dishes and archived dishes", () => {
    const soldOutOrder: Array<ClientOrderItemInput> = [
      {
        dishId: "sold-out-pizza",
        nameEn: "Sold Out Pizza",
        nameAr: "بيتزا",
        quantity: 1,
        modifiersSummaryEn: "Classic",
        modifiersSummaryAr: "كلاسيك",
        note: "",
        station: "stone-oven",
        lineTotalPiasters: 30_000,
        ownerName: "Guest",
      },
    ];
    const soldRes = priceOrderItemsAgainstCatalog(soldOutOrder, SAMPLE_CATALOG);
    expect(soldRes.ok).toBe(false);
    if (soldRes.ok) {
      throw new Error("Expected sold_out failure");
    }
    expect(soldRes.reason).toBe("sold_out");
    expect(soldRes.unavailableDishIds).toEqual(["sold-out-pizza"]);

    const archivedOrder: Array<ClientOrderItemInput> = [
      {
        dishId: "archived-pie",
        nameEn: "Old Pie",
        nameAr: "فطيرة",
        quantity: 1,
        modifiersSummaryEn: "Apple",
        modifiersSummaryAr: "تفاح",
        note: "",
        station: "stone-oven",
        lineTotalPiasters: 15_000,
        ownerName: "Guest",
      },
    ];
    const archRes = priceOrderItemsAgainstCatalog(archivedOrder, SAMPLE_CATALOG);
    expect(archRes.ok).toBe(false);
    if (archRes.ok) {
      throw new Error("Expected archived failure");
    }
    expect(archRes.reason).toBe("sold_out");
    expect(archRes.unavailableDishIds).toEqual(["archived-pie"]);
  });

  it("rejects unknown forged modifier ids", () => {
    const badModOrder: Array<ClientOrderItemInput> = [
      {
        dishId: "double-smash-burger",
        nameEn: "Double Smash",
        nameAr: "دبل سماش",
        quantity: 1,
        modifiersSummaryEn: "",
        modifiersSummaryAr: "",
        requiredOption: {
          id: "non-existent-modifier",
          labelEn: "Hack",
          labelAr: "هاك",
          deltaPiasters: 0,
        },
        note: "",
        station: "cast-iron",
        lineTotalPiasters: 27_500,
        ownerName: "Guest",
      },
    ];
    const result = priceOrderItemsAgainstCatalog(badModOrder, SAMPLE_CATALOG);
    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("Expected invalid_item failure");
    }
    expect(result.reason).toBe("invalid_item");
  });

  it("rejects NaN, Infinity, zero, and negative quantities", () => {
    for (const badQty of [Number.NaN, Number.POSITIVE_INFINITY, 0, -2]) {
      const order: Array<ClientOrderItemInput> = [
        {
          dishId: "double-smash-burger",
          nameEn: "Double Smash",
          nameAr: "دبل سماش",
          quantity: badQty,
          modifiersSummaryEn: "Double",
          modifiersSummaryAr: "دبل",
          note: "",
          station: "cast-iron",
          lineTotalPiasters: 100,
          ownerName: "Guest",
        },
      ];
      const result = priceOrderItemsAgainstCatalog(order, SAMPLE_CATALOG);
      expect(result.ok).toBe(false);
      if (result.ok) {
        throw new Error(`Expected failure for quantity ${String(badQty)}`);
      }
      expect(result.reason).toBe("invalid_item");
      expect(result.unavailableDishIds).toEqual(["double-smash-burger"]);
    }
  });

  it("applies negative catalog deltas and clamps only the final unit price at zero", () => {
    const negativeCatalog = new Map<string, CatalogDishForPricing>([
      [
        "specialty-flat-white",
        {
          dishId: "specialty-flat-white",
          nameEn: "Specialty Espresso / Flat White",
          nameAr: "اسبريسو / فلات وايت مختص",
          station: "bar",
          pricePiasters: 11_000,
          soldOut: false,
          isArchived: false,
          requiredOptions: [
            { id: "flat-white", labelEn: "Flat White", labelAr: "فلات وايت", deltaPiasters: 0 },
            { id: "cortado", labelEn: "Cortado", labelAr: "كورتادو", deltaPiasters: -1000 },
            { id: "double-espresso", labelEn: "Double Espresso", labelAr: "دبل اسبريسو", deltaPiasters: -2500 },
          ],
          extras: [
            { id: "oat-milk", labelEn: "Oat Milk Upgrade", labelAr: "حليب شوفان", deltaPiasters: 3500 },
          ],
        },
      ],
      [
        "tiny-tester",
        {
          dishId: "tiny-tester",
          nameEn: "Tiny Tester",
          nameAr: "اختبار صغير",
          station: "bar",
          pricePiasters: 1000,
          soldOut: false,
          isArchived: false,
          requiredOptions: [
            { id: "mini", labelEn: "Mini", labelAr: "ميني", deltaPiasters: -5000 },
          ],
          extras: [],
        },
      ],
    ]);

    // Catalog -1000 applies even though the client forges a positive delta:
    // 11000 - 1000 = 10000.
    const cortado = priceOrderItemsAgainstCatalog(
      [makeForgedItem("specialty-flat-white", "cortado", 99_999)],
      negativeCatalog,
    );
    expect(cortado.ok).toBe(true);
    if (!cortado.ok) {
      throw new Error("Expected cortado pricing to succeed");
    }
    expect(cortado.menuTotalPiasters).toBe(10_000);

    // Catalog -2500 applies even though the client forges an even cheaper one:
    // 11000 - 2500 = 8500 (client delta ignored).
    const doubleEspresso = priceOrderItemsAgainstCatalog(
      [makeForgedItem("specialty-flat-white", "double-espresso", -999_999)],
      negativeCatalog,
    );
    expect(doubleEspresso.ok).toBe(true);
    if (!doubleEspresso.ok) {
      throw new Error("Expected double-espresso pricing to succeed");
    }
    expect(doubleEspresso.menuTotalPiasters).toBe(8500);

    // A catalog delta larger than the base price clamps the unit price at 0,
    // never below.
    const clamped = priceOrderItemsAgainstCatalog(
      [makeForgedItem("tiny-tester", "mini", 0)],
      negativeCatalog,
    );
    expect(clamped.ok).toBe(true);
    if (!clamped.ok) {
      throw new Error("Expected clamped pricing to succeed");
    }
    expect(clamped.menuTotalPiasters).toBe(0);
    expect(clamped.pricedItems[0]?.lineTotalPiasters).toBe(0);
  });

  it("uses canonical DEFAULT_MENU_SEED pricing fallback and ignores forged client prices", () => {
    const seedCatalog = buildDefaultMenuCatalogMap();
    expect(seedCatalog.size).toBeGreaterThanOrEqual(21);

    const forgedOrder: Array<ClientOrderItemInput> = [
      {
        dishId: "double-smash-burger",
        nameEn: "Tampered",
        nameAr: "مزور",
        quantity: 2,
        modifiersSummaryEn: "Forged",
        modifiersSummaryAr: "مزور",
        requiredOption: {
          id: "triple-300g",
          labelEn: "Triple",
          labelAr: "تريبل",
          deltaPiasters: 0,
        },
        note: "",
        station: "bar",
        lineTotalPiasters: 1,
        ownerName: "Guest",
      },
    ];
    const result = priceOrderItemsAgainstCatalog(forgedOrder, seedCatalog);
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error("Expected DEFAULT_MENU_SEED pricing to succeed");
    }
    // (27500 + 9500) * 2 = 74000 piasters
    expect(result.menuTotalPiasters).toBe(74_000);
    expect(result.pricedItems[0]?.lineTotalPiasters).toBe(74_000);
    expect(result.pricedItems[0]?.station).toBe("cast-iron");
  });
});

const opt = (id: string, deltaPiasters: number) => ({ id, labelEn: id, labelAr: id, deltaPiasters });

describe("withCurrentMenuPrices", () => {
  const line = { dishId: "koshari", basePiasters: 10_000, requiredOption: opt("large", 2000), extras: [opt("onions", 500)], quantity: 2 };

  it("shows today's base, option and extra prices", () => {
    const priced = withCurrentMenuPrices(line, { pricePiasters: 12_000, requiredOptions: [opt("large", 2500)], extras: [opt("onions", 700)] });
    expect(priced).toMatchObject({ basePiasters: 12_000, requiredOption: { deltaPiasters: 2500 }, extras: [{ deltaPiasters: 700 }], quantity: 2 });
  });

  it("keeps the old price for an option the menu no longer has", () => {
    const priced = withCurrentMenuPrices(line, { pricePiasters: 12_000, requiredOptions: [opt("small", 0)], extras: [] });
    expect(priced).toMatchObject({ basePiasters: 12_000, requiredOption: { id: "large", deltaPiasters: 2000 }, extras: [{ deltaPiasters: 500 }] });
  });

  it("leaves a line alone when the dish is gone from the menu", () => {
    expect(withCurrentMenuPrices(line, null)).toBe(line);
  });
});
