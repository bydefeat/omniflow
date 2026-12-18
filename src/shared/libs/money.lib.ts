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
