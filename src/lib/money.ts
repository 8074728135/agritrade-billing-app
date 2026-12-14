/**
 * Pure integer-paise money utilities.
 * Zero floating-point arithmetic is used for currency storage or calculation.
 */

export function formatIndianDigits(integerStr: string): string {
  const digits = integerStr.replace(/^0+(?=\d)/, "");
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const remaining = digits.slice(0, -3);
  const groupedRemaining = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${groupedRemaining},${lastThree}`;
}

export function formatPaise(paise: number, withSymbol = true): string {
  if (!Number.isSafeInteger(paise)) {
    throw new Error(`Money must be a safe integer number of paise, received ${paise}`);
  }
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  const grouped = formatIndianDigits(String(rupees));
  const formatted = `${grouped}.${String(remPaise).padStart(2, "0")}`;
  const prefix = `${negative ? "-" : ""}${withSymbol ? "₹" : ""}`;
  return `${prefix}${formatted}`;
}

/**
 * Parse a decimal rupee input string (e.g. "1,234.50" or "45.5") into integer paise
 * without using floating point multiplication.
 */
export function parseRupeesToPaise(input: string): number {
  const cleaned = input.replace(/[₹,\s]/g, "").trim();
  if (!cleaned) return 0;
  const match = /^(-)?(\d+)(?:\.(\d*))?$/.exec(cleaned);
  if (!match) {
    throw new Error(`Invalid rupee amount: "${input}"`);
  }
  const sign = match[1] ? -1 : 1;
  const whole = Number.parseInt(match[2], 10);
  const fracRaw = match[3] ?? "";
  const fracPadded = (fracRaw + "00").slice(0, 2);
  let paiseFrac = Number.parseInt(fracPadded, 10);
  // Half-up rounding if >2 fractional digits provided
  if (fracRaw.length > 2 && Number.parseInt(fracRaw[2], 10) >= 5) {
    paiseFrac += 1;
  }
  return sign * (whole * 100 + paiseFrac);
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o > 0 ? `${TENS[t]} ${ONES[o]}` : TENS[t];
}

function integerToIndianWords(num: number): string {
  if (num === 0) return "Zero";
  const parts: string[] = [];
  let rem = num;

  const crores = Math.floor(rem / 10_000_000);
  if (crores > 0) {
    parts.push(`${integerToIndianWords(crores)} Crore`);
    rem %= 10_000_000;
  }
  const lakhs = Math.floor(rem / 100_000);
  if (lakhs > 0) {
    parts.push(`${twoDigitsToWords(lakhs)} Lakh`);
    rem %= 100_000;
  }
  const thousands = Math.floor(rem / 1000);
  if (thousands > 0) {
    parts.push(`${twoDigitsToWords(thousands)} Thousand`);
    rem %= 1000;
  }
  const hundreds = Math.floor(rem / 100);
  if (hundreds > 0) {
    parts.push(`${ONES[hundreds]} Hundred`);
    rem %= 100;
  }
  if (rem > 0) {
    parts.push(twoDigitsToWords(rem));
  }
  return parts.join(" ");
}

export function paiseToIndianWords(paise: number): string {
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  const rupeeText = `${integerToIndianWords(rupees)} ${rupees === 1 ? "Rupee" : "Rupees"}`;
  if (remPaise === 0) {
    return `${rupeeText} Only`;
  }
  return `${rupeeText} and ${twoDigitsToWords(remPaise)} Paise Only`;
}
