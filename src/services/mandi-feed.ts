/**
 * Optional public Mandi price suggestion adapter (Prompt 4).
 * Provides wholesale modal reference prices (AGMARKNET / e-NAM style)
 * as non-overwriting suggestions next to the seller's own daily prices.
 */
export interface MandiSuggestion {
  sku: string;
  marketName: string;
  modalPricePaise: number;
  minPricePaise: number;
  maxPricePaise: number;
  unit: string;
  reportedDate: string;
}

const REFERENCE_MANDI_PRICES: Record<string, Omit<MandiSuggestion, "sku" | "reportedDate">> = {
  "VEG-001": { marketName: "Madurai Oddanchatram Mandi", modalPricePaise: 3800, minPricePaise: 3200, maxPricePaise: 4200, unit: "KG" },
  "VEG-002": { marketName: "Dindigul Onion Market", modalPricePaise: 4400, minPricePaise: 4000, maxPricePaise: 4800, unit: "KG" },
  "VEG-003": { marketName: "Mettupalayam Mandi", modalPricePaise: 3300, minPricePaise: 2900, maxPricePaise: 3600, unit: "KG" },
  "VEG-004": { marketName: "Madurai Central Mandi", modalPricePaise: 4600, minPricePaise: 4200, maxPricePaise: 5200, unit: "KG" },
  "VEG-005": { marketName: "Oddanchatram Mandi", modalPricePaise: 5500, minPricePaise: 4800, maxPricePaise: 6000, unit: "KG" },
  "VEG-006": { marketName: "Koyambedu Wholesale", modalPricePaise: 7200, minPricePaise: 6500, maxPricePaise: 7800, unit: "KG" },
  "FRT-001": { marketName: "Trichy Banana Mandi", modalPricePaise: 6200, minPricePaise: 5800, maxPricePaise: 6800, unit: "DOZEN" },
  "FRT-002": { marketName: "Pollachi Coconut Yard", modalPricePaise: 3400, minPricePaise: 3100, maxPricePaise: 3800, unit: "PIECE" },
  "FRT-003": { marketName: "Koyambedu Fruit Mandi", modalPricePaise: 16000, minPricePaise: 15000, maxPricePaise: 17500, unit: "KG" },
  "GRN-001": { marketName: "Thanjavur Grain Yard", modalPricePaise: 5600, minPricePaise: 5400, maxPricePaise: 6000, unit: "KG" },
  "SPC-002": { marketName: "Erode Spice Mandi", modalPricePaise: 18000, minPricePaise: 17200, maxPricePaise: 19000, unit: "KG" },
};

export async function fetchMandiSuggestions(skus: string[]): Promise<Record<string, MandiSuggestion>> {
  const reportedDate = new Date().toISOString().slice(0, 10);
  const result: Record<string, MandiSuggestion> = {};
  for (const sku of skus) {
    const entry = REFERENCE_MANDI_PRICES[sku];
    if (entry) {
      result[sku] = {
        sku,
        reportedDate,
        ...entry,
      };
    }
  }
  return result;
}
