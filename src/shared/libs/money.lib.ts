export type Vnd = bigint;

export const VAT_RATES = ["0", "5", "8", "10", "KCT"] as const;
export type VatRate = (typeof VAT_RATES)[number];

const MAX_VND = 10n ** 18n - 1n;

export function parseVnd(value: string | number | bigint): Vnd {
  if (typeof value === "bigint") return assertRange(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value)) throw new RangeError("Số tiền phải là số nguyên đồng");
    return assertRange(BigInt(value));
  }
  const decimal = /^(-?\d+)\.(\d{1,2})$/.exec(value.trim());
  if (decimal) {
    if (/[1-9]/.test(decimal[2])) throw new RangeError("Số tiền phải là số nguyên đồng");
    return assertRange(BigInt(decimal[1]));
  }
  const text = value.trim().replace(/[.\s]/g, "").replace(/đ$/i, "");
  if (!/^-?\d+$/.test(text)) throw new RangeError("Số tiền phải là số nguyên đồng");
  return assertRange(BigInt(text));
}

function assertRange(value: Vnd) {
  if (value > MAX_VND || value < -MAX_VND) throw new RangeError("Số tiền vượt giới hạn");
  return value;
}

function parseHundredths(quantity: string | number) {
  const text = typeof quantity === "number" ? String(quantity) : quantity.trim();
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) throw new RangeError("Số lượng tối đa 2 chữ số thập phân");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
}

function divideHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (numerator < 0n) return -divideHalfUp(-numerator, denominator);
  return (numerator * 2n + denominator) / (denominator * 2n);
}

export function lineAmount(quantity: string | number, unitPrice: Vnd): Vnd {
  if (unitPrice < 0n) throw new RangeError("Đơn giá không được âm");
  return divideHalfUp(parseHundredths(quantity) * unitPrice, 100n);
}

export function vatAmount(base: Vnd, rate: VatRate): Vnd {
  if (rate === "KCT" || rate === "0") return 0n;
  return divideHalfUp(base * BigInt(rate), 100n);
}

export function sumVnd(values: Iterable<Vnd>): Vnd {
  let total = 0n;
  for (const v of values) total += v;
  return assertRange(total);
}

export function formatVnd(value: Vnd | string | null | undefined) {
  if (value == null || value === "") return "—";
  const amount = typeof value === "bigint" ? value : parseVnd(value);
  const digits = (amount < 0n ? -amount : amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${amount < 0n ? "-" : ""}${digits} đ`;
}

const DIGITS = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
const GROUP_UNITS = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

function readTriple(value: number, full: boolean) {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const words: string[] = [];
  if (full || hundreds > 0) words.push(DIGITS[hundreds], "trăm");
  if (tens === 0) {
    if (units > 0 && words.length > 0) words.push("linh");
  } else if (tens === 1) {
    words.push("mười");
  } else {
    words.push(DIGITS[tens], "mươi");
  }
  if (units === 0) return words;
  if (units === 1 && tens > 1) words.push("mốt");
  else if (units === 5 && tens > 0) words.push("lăm");
  else words.push(DIGITS[units]);
  return words;
}

export function readVnd(value: Vnd | string): string {
  const amount = typeof value === "bigint" ? value : parseVnd(value);
  if (amount === 0n) return "Không đồng";
  const negative = amount < 0n;
  let rest = negative ? -amount : amount;
  const groups: number[] = [];
  while (rest > 0n) {
    groups.push(Number(rest % 1000n));
    rest /= 1000n;
  }
  const words: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue;
    words.push(...readTriple(groups[i], i < groups.length - 1));
    if (GROUP_UNITS[i]) words.push(GROUP_UNITS[i]);
  }
  const text = `${negative ? "âm " : ""}${words.join(" ")} đồng`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function readVndOnVoucher(value: Vnd | string): string {
  const amount = typeof value === "bigint" ? value : parseVnd(value);
  return amount !== 0n && amount % 1000n === 0n ? `${readVnd(amount)} chẵn` : readVnd(amount);
}

const QUANTITY_PATTERN = /^(\d{1,8})(?:\.(\d{1,2}))?$/;

export function normalizeQuantity(value: string | number): string {
  const text = typeof value === "number" ? String(value) : value.trim().replace(",", ".");
  const match = QUANTITY_PATTERN.exec(text);
  if (!match) throw new RangeError("Số lượng tối đa 8 chữ số phần nguyên và 2 chữ số thập phân");
  const integer = BigInt(match[1]).toString();
  const decimals = (match[2] ?? "").padEnd(2, "0");
  return `${integer}.${decimals}`;
}

export function compareQuantity(a: string | number, b: string | number) {
  const x = parseHundredths(normalizeQuantity(a));
  const y = parseHundredths(normalizeQuantity(b));
  return x === y ? 0 : x < y ? -1 : 1;
}

export function isPositiveQuantity(value: string | number) {
  try {
    return parseHundredths(normalizeQuantity(value)) > 0n;
  } catch {
    return false;
  }
}

export function isVatRate(value: unknown): value is VatRate {
  return typeof value === "string" && (VAT_RATES as readonly string[]).includes(value);
}

export type LineInput = { quantity: string | number; unitPrice: Vnd | string; vatRate: VatRate };
export type LineMoney = { amount: Vnd; taxAmount: Vnd; totalAmount: Vnd };

export function computeLine(line: LineInput): LineMoney {
  const unitPrice = typeof line.unitPrice === "bigint" ? line.unitPrice : parseVnd(line.unitPrice);
  const amount = lineAmount(normalizeQuantity(line.quantity), unitPrice);
  const taxAmount = vatAmount(amount, line.vatRate);
  return { amount, taxAmount, totalAmount: amount + taxAmount };
}

export function computeTotals(lines: LineMoney[]): LineMoney {
  return {
    amount: sumVnd(lines.map((l) => l.amount)),
    taxAmount: sumVnd(lines.map((l) => l.taxAmount)),
    totalAmount: sumVnd(lines.map((l) => l.totalAmount)),
  };
}

export function maxVnd(a: Vnd, b: Vnd): Vnd {
  return a > b ? a : b;
}
