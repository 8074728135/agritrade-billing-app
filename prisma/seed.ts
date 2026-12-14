import { PrismaClient, ProductUnit, BaseUnit, TaxMode, Language, PriceSource, StockMovementReason } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

export const SAMPLE_PRODUCTS: Array<{
  sku: string;
  nameEn: string;
  nameTa: string;
  nameTe: string;
  nameHi: string;
  category: string;
  unit: ProductUnit;
  baseUnit: BaseUnit;
  hsnCode: string;
  gstRateBps: number;
  isLoose: boolean;
  lowStockThresholdBase: number;
  todayPricePaise: number;
  yesterdayPricePaise: number;
  initialStockBase: number;
}> = [
  {
    sku: "VEG-001",
    nameEn: "Tomato (Nattu)",
    nameTa: "நாட்டு தக்காளி",
    nameTe: "నాటు టమోటా",
    nameHi: "देशी टमाटर",
    category: "Vegetables",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0702",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 10000,
    todayPricePaise: 3600,
    yesterdayPricePaise: 3400,
    initialStockBase: 45000,
  },
  {
    sku: "VEG-002",
    nameEn: "Red Onion",
    nameTa: "பெரிய வெங்காயம்",
    nameTe: "ఉల్లిపాయలు",
    nameHi: "लाल प्याज",
    category: "Vegetables",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0703",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 15000,
    todayPricePaise: 4200,
    yesterdayPricePaise: 4000,
    initialStockBase: 60000,
  },
  {
    sku: "VEG-003",
    nameEn: "Potato",
    nameTa: "உருளைக்கிழங்கு",
    nameTe: "బంగాళాదుంప",
    nameHi: "आलू",
    category: "Vegetables",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0701",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 15000,
    todayPricePaise: 3200,
    yesterdayPricePaise: 3200,
    initialStockBase: 55000,
  },
  {
    sku: "VEG-004",
    nameEn: "Brinjal (Purple)",
    nameTa: "கத்திரிக்காய்",
    nameTe: "వంకాయ",
    nameHi: "बैंगन",
    category: "Vegetables",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0709",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 5000,
    todayPricePaise: 4800,
    yesterdayPricePaise: 4500,
    initialStockBase: 18000,
  },
  {
    sku: "VEG-005",
    nameEn: "Ladies Finger (Okra)",
    nameTa: "வெண்டைக்காய்",
    nameTe: "బెండకాయ",
    nameHi: "भिंडी",
    category: "Vegetables",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0709",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 5000,
    todayPricePaise: 5200,
    yesterdayPricePaise: 5000,
    initialStockBase: 4000, // Deliberately below threshold to show low-stock alert
  },
  {
    sku: "VEG-006",
    nameEn: "Green Chilli",
    nameTa: "பச்சை மிளகாய்",
    nameTe: "పచ్చి మిర్చి",
    nameHi: "हरी मिर्च",
    category: "Vegetables",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0709",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 2000,
    todayPricePaise: 7000,
    yesterdayPricePaise: 6800,
    initialStockBase: 8000,
  },
  {
    sku: "VEG-007",
    nameEn: "Coriander Leaves",
    nameTa: "கொத்தமல்லி",
    nameTe: "కొత్తిమీర",
    nameHi: "हरा धनिया",
    category: "Vegetables",
    unit: "PIECE",
    baseUnit: "PIECE",
    hsnCode: "0709",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 10,
    todayPricePaise: 1500,
    yesterdayPricePaise: 1500,
    initialStockBase: 35,
  },
  {
    sku: "FRT-001",
    nameEn: "Banana (Yelakki)",
    nameTa: "ஏலக்கி வாழைப்பழம்",
    nameTe: "యాలక్కి అరటిపండు",
    nameHi: "इलायची केला",
    category: "Fruits",
    unit: "DOZEN",
    baseUnit: "PIECE",
    hsnCode: "0803",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 24,
    todayPricePaise: 6500,
    yesterdayPricePaise: 6000,
    initialStockBase: 120,
  },
  {
    sku: "FRT-002",
    nameEn: "Coconut (Medium)",
    nameTa: "தேங்காய்",
    nameTe: "కొబ్బరికాయ",
    nameHi: "नारियल",
    category: "Fruits",
    unit: "PIECE",
    baseUnit: "PIECE",
    hsnCode: "0801",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 15,
    todayPricePaise: 3500,
    yesterdayPricePaise: 3500,
    initialStockBase: 60,
  },
  {
    sku: "FRT-003",
    nameEn: "Pomegranate",
    nameTa: "மாதுளை",
    nameTe: "దానిమ్మ",
    nameHi: "अनार",
    category: "Fruits",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0810",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 5000,
    todayPricePaise: 16500,
    yesterdayPricePaise: 16000,
    initialStockBase: 22000,
  },
  {
    sku: "GRN-001",
    nameEn: "Sona Masoori Rice (Loose)",
    nameTa: "சோனா மசூரி அரிசி",
    nameTe: "సోనా మసూరి బియ్యం",
    nameHi: "सोना मसूरी चावल",
    category: "Grains & Pulses",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "1006",
    gstRateBps: 0,
    isLoose: true,
    lowStockThresholdBase: 25000,
    todayPricePaise: 5800,
    yesterdayPricePaise: 5800,
    initialStockBase: 100000,
  },
  {
    sku: "GRN-002",
    nameEn: "Toor Dal (Pack 1 kg)",
    nameTa: "துவரம் பருப்பு (1 கிலோ)",
    nameTe: "కందిపప్పు (1 కిలో)",
    nameHi: "तूर दाल (1 किग्रा पैक)",
    category: "Grains & Pulses",
    unit: "PACK",
    baseUnit: "PIECE",
    hsnCode: "0713",
    gstRateBps: 500,
    isLoose: false,
    lowStockThresholdBase: 10,
    todayPricePaise: 14800,
    yesterdayPricePaise: 14500,
    initialStockBase: 40,
  },
  {
    sku: "GRN-003",
    nameEn: "Chana Dal (Pack 1 kg)",
    nameTa: "கடலைப் பருப்பு (1 கிலோ)",
    nameTe: "శనగపప్పు (1 కిలో)",
    nameHi: "चना दाल (1 किग्रा पैक)",
    category: "Grains & Pulses",
    unit: "PACK",
    baseUnit: "PIECE",
    hsnCode: "0713",
    gstRateBps: 500,
    isLoose: false,
    lowStockThresholdBase: 10,
    todayPricePaise: 9600,
    yesterdayPricePaise: 9500,
    initialStockBase: 30,
  },
  {
    sku: "OIL-001",
    nameEn: "Sunflower Oil (1 L)",
    nameTa: "சூரியகாந்தி எண்ணெய் (1 லிட்டர்)",
    nameTe: "సన్ ఫ్లవర్ ఆయిల్ (1 లీ)",
    nameHi: "सूरजमुखी तेल (1 लीटर)",
    category: "Dairy & Oils",
    unit: "LITRE",
    baseUnit: "ML",
    hsnCode: "1512",
    gstRateBps: 500,
    isLoose: false,
    lowStockThresholdBase: 10000,
    todayPricePaise: 13800,
    yesterdayPricePaise: 13800,
    initialStockBase: 35000,
  },
  {
    sku: "DRY-001",
    nameEn: "Fresh Cow Milk (1 L)",
    nameTa: "பசும்பால் (1 லிட்டர்)",
    nameTe: "ఆవు పాలు (1 లీ)",
    nameHi: "ताज़ा गाय का दूध (1 लीटर)",
    category: "Dairy & Oils",
    unit: "LITRE",
    baseUnit: "ML",
    hsnCode: "0401",
    gstRateBps: 0,
    isLoose: false,
    lowStockThresholdBase: 8000,
    todayPricePaise: 6400,
    yesterdayPricePaise: 6400,
    initialStockBase: 24000,
  },
  {
    sku: "DRY-002",
    nameEn: "Pure Cow Ghee (500 ml Pack)",
    nameTa: "பசு நெய் (500 மி.லி)",
    nameTe: "ఆవు నెయ్యి (500 మి.లీ)",
    nameHi: "शुद्ध देसी घी (500 मिली)",
    category: "Dairy & Oils",
    unit: "PACK",
    baseUnit: "PIECE",
    hsnCode: "0405",
    gstRateBps: 1200,
    isLoose: false,
    lowStockThresholdBase: 5,
    todayPricePaise: 32500,
    yesterdayPricePaise: 32500,
    initialStockBase: 18,
  },
  {
    sku: "SPC-001",
    nameEn: "Turmeric Powder (200 g Pack)",
    nameTa: "மஞ்சள் தூள் (200 கிராம்)",
    nameTe: "పసుపు పొడి (200 గ్రా)",
    nameHi: "हल्दी पाउडर (200 ग्राम)",
    category: "Spices & Condiments",
    unit: "PACK",
    baseUnit: "PIECE",
    hsnCode: "0910",
    gstRateBps: 500,
    isLoose: false,
    lowStockThresholdBase: 10,
    todayPricePaise: 5800,
    yesterdayPricePaise: 5800,
    initialStockBase: 25,
  },
  {
    sku: "SPC-002",
    nameEn: "Tamarind (Seedless)",
    nameTa: "புளி (விதையில்லாதது)",
    nameTe: "చింతపండు",
    nameHi: "इमली (बीज रहित)",
    category: "Spices & Condiments",
    unit: "KG",
    baseUnit: "G",
    hsnCode: "0813",
    gstRateBps: 500,
    isLoose: true,
    lowStockThresholdBase: 3000,
    todayPricePaise: 18500,
    yesterdayPricePaise: 18000,
    initialStockBase: 12000,
  },
  {
    sku: "PKG-001",
    nameEn: "Jaggery Powder (1 kg Pack)",
    nameTa: "நாட்டு சர்க்கரை (1 கிலோ)",
    nameTe: "బెల్లం పొడి (1 కిలో)",
    nameHi: "गुड़ पाउडर (1 किग्रा पैक)",
    category: "Packaged Goods",
    unit: "PACK",
    baseUnit: "PIECE",
    hsnCode: "1701",
    gstRateBps: 500,
    isLoose: false,
    lowStockThresholdBase: 8,
    todayPricePaise: 8500,
    yesterdayPricePaise: 8500,
    initialStockBase: 22,
  },
  {
    sku: "PKG-002",
    nameEn: "Filter Coffee Powder (500 g)",
    nameTa: "பில்டர் காபி தூள் (500 கிராம்)",
    nameTe: "ఫిల్టర్ కాఫీ పొడి (500 గ్రా)",
    nameHi: "फ़िल्टर कॉफ़ी पाउडर (500 ग्राम)",
    category: "Packaged Goods",
    unit: "PACK",
    baseUnit: "PIECE",
    hsnCode: "0901",
    gstRateBps: 1800,
    isLoose: false,
    lowStockThresholdBase: 6,
    todayPricePaise: 24500,
    yesterdayPricePaise: 24500,
    initialStockBase: 5, // Below threshold
  },
];

import { getIstDateOnly } from "../src/lib/date-ist";

function startOfUtcDay(offsetDays = 0): Date {
  return getIstDateOnly(offsetDays);
}

async function main() {
  const ownerPasswordHash = await bcrypt.hash("Owner143", 12);
  const secondaryPasswordHash = await bcrypt.hash("Demo@1234", 12);
  const customerDemoPasswordHash = await bcrypt.hash("Customer@123", 12);

  // Primary store owner (username: owner143, password: Owner143)
  const seller = await prisma.seller.upsert({
    where: { phone: "9876543210" },
    update: {
      username: "owner143",
      passwordHash: ownerPasswordHash,
      upiId: "msgowrish@sbi",
    },
    create: {
      username: "owner143",
      businessName: "Kaveri Fresh Agro Mart",
      ownerName: "Sundaram Murugan",
      phone: "9876543210",
      email: "kaveri@agritrade.in",
      passwordHash: ownerPasswordHash,
      gstin: "33AABCK1234M1Z5",
      stateCode: "33",
      address: "14 Gandhi Market Road, Madurai, Tamil Nadu 625001",
      upiId: "msgowrish@sbi",
      bankDetails: "SBI Madurai Main • A/C 30491827361 • IFSC SBIN0000869",
      preferredLanguage: Language.en,
      taxMode: TaxMode.REGULAR,
      invoicePrefix: "AT",
      roundOffEnabled: true,
      onboardingCompleted: true,
    },
  });

  // Secondary seller (Telangana) for cross-tenant authorization testing
  const seller2 = await prisma.seller.upsert({
    where: { phone: "9123456780" },
    update: {
      upiId: "msgowrish@sbi",
    },
    create: {
      businessName: "Deccan Rythu Bazaar",
      ownerName: "Lakshmi Narayana",
      phone: "9123456780",
      email: "deccan@agritrade.in",
      passwordHash: secondaryPasswordHash,
      gstin: "36AABCD5678K1Z9",
      stateCode: "36",
      address: "22 Bowenpally Yard, Hyderabad, Telangana 500011",
      upiId: "msgowrish@sbi",
      preferredLanguage: Language.te,
      taxMode: TaxMode.REGULAR,
      invoicePrefix: "DR",
      roundOffEnabled: true,
      onboardingCompleted: true,
    },
  });

  const today = startOfUtcDay(0);
  const yesterday = startOfUtcDay(-1);

  for (const targetSeller of [seller, seller2]) {
    for (const item of SAMPLE_PRODUCTS) {
      const product = await prisma.product.upsert({
        where: {
          sellerId_sku: {
            sellerId: targetSeller.id,
            sku: item.sku,
          },
        },
        update: {},
        create: {
          sellerId: targetSeller.id,
          sku: item.sku,
          nameEn: item.nameEn,
          nameTa: item.nameTa,
          nameTe: item.nameTe,
          nameHi: item.nameHi,
          category: item.category,
          unit: item.unit,
          baseUnit: item.baseUnit,
          hsnCode: item.hsnCode,
          gstRateBps: item.gstRateBps,
          isLoose: item.isLoose,
          lowStockThresholdBase: item.lowStockThresholdBase,
          isActive: true,
        },
      });

      await prisma.dailyPrice.upsert({
        where: { productId_date: { productId: product.id, date: today } },
        update: {},
        create: {
          sellerId: targetSeller.id,
          productId: product.id,
          date: today,
          sellingPricePaise: item.todayPricePaise,
          source: PriceSource.MANUAL,
        },
      });

      await prisma.dailyPrice.upsert({
        where: { productId_date: { productId: product.id, date: yesterday } },
        update: {},
        create: {
          sellerId: targetSeller.id,
          productId: product.id,
          date: yesterday,
          sellingPricePaise: item.yesterdayPricePaise,
          source: PriceSource.MANUAL,
        },
      });

      const existingMoves = await prisma.stockMovement.count({
        where: { sellerId: targetSeller.id, productId: product.id },
      });
      if (existingMoves === 0) {
        await prisma.stockMovement.create({
          data: {
            sellerId: targetSeller.id,
            productId: product.id,
            changeBaseUnits: item.initialStockBase,
            reason: StockMovementReason.PURCHASE,
            reference: "OPENING-STOCK",
          },
        });
      }
    }
  }

  // Seed 3 sample customers (first customer has portal login enabled for testing)
  const sampleCustomers = [
    {
      name: "Anand Tiffin Centre",
      phone: "9842100112",
      email: "anand@customer.in",
      passwordHash: customerDemoPasswordHash,
      gstin: "33AABCA8812L1Z2",
      stateCode: "33",
      address: "88 Anna Nagar, Madurai",
    },
    {
      name: "Meenakshi Mess",
      phone: "9443122334",
      email: null,
      passwordHash: null,
      gstin: null,
      stateCode: "33",
      address: "19 West Masi Street, Madurai",
    },
    {
      name: "Sri Sai Traders (Inter-state)",
      phone: "9985099850",
      email: null,
      passwordHash: null,
      gstin: "36AABCS4411P1Z8",
      stateCode: "36",
      address: "41 Begum Bazaar, Hyderabad",
    },
  ];

  for (const c of sampleCustomers) {
    await prisma.customer.upsert({
      where: {
        sellerId_phone: {
          sellerId: seller.id,
          phone: c.phone,
        },
      },
      update: c.passwordHash
        ? {
            email: c.email,
            passwordHash: c.passwordHash,
          }
        : {},
      create: {
        sellerId: seller.id,
        ...c,
      },
    });
  }

  // Seed initial cached marketplace comparison prices (Phase 4 isolated cache)
  const existingExt = await prisma.externalPrice.count({ where: { sellerId: seller.id } });
  if (existingExt === 0) {
    const { refreshExternalPricesForSeller } = await import("../src/services/price-comparison");
    await refreshExternalPricesForSeller(seller.id, true);
  }

  console.log("Seeded AgriTrade Ledger & Compare with 20 products, 2 sellers, 3 customers, and cached external prices.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
