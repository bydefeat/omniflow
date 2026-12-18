import {
  ASSET_CLASS_META,
  type AssetClass,
  FIXED_ASSET_MIN_COST,
  FIXED_ASSET_MIN_LIFE_MONTHS,
  TOOL_MAX_ALLOCATION_MONTHS,
} from "./assets.constant";

export function classifyAsset(cost: bigint, usefulLifeMonths: number): AssetClass {
  return cost >= FIXED_ASSET_MIN_COST && usefulLifeMonths >= FIXED_ASSET_MIN_LIFE_MONTHS ? "FIXED_ASSET" : "TOOL";
}

export function classReason(cost: bigint, usefulLifeMonths: number) {
  if (classifyAsset(cost, usefulLifeMonths) === "FIXED_ASSET") {
    return "Nguyên giá từ 30.000.000 đ và thời gian sử dụng từ 1 năm trở lên: ghi nhận TSCĐ, trích khấu hao";
  }
  if (cost < FIXED_ASSET_MIN_COST) return "Nguyên giá dưới 30.000.000 đ: theo dõi là công cụ, dụng cụ, phân bổ chi phí";
  return "Thời gian sử dụng dưới 1 năm: theo dõi là công cụ, dụng cụ";
}

export function formatAssetCode(assetClass: AssetClass, year: number, sequence: number) {
  return `${ASSET_CLASS_META[assetClass].prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export function formatHandoverCode(year: number, sequence: number) {
  return `BG-${year}-${String(sequence).padStart(4, "0")}`;
}

export function nextSequence(codes: string[]) {
  return codes.reduce((max, code) => Math.max(max, Number(code.split("-").at(-1)) || 0), 0) + 1;
}

export function unitsAvailable(item: { quantity: string; approvedQuantity: string | null }, recorded: number) {
  return Math.max(0, Math.floor(Number(item.approvedQuantity ?? item.quantity)) - recorded);
}

export function defaultUnitCost(item: { unitPrice: string; approvedUnitPrice: string | null }) {
  return item.approvedUnitPrice ?? item.unitPrice;
}

const PERIOD_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isPeriod(value: string) {
  return PERIOD_PATTERN.test(value);
}

export function periodIndex(value: string) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  if (!Number.isInteger(year) || !(month >= 1 && month <= 12)) throw new RangeError(`Kỳ không hợp lệ: ${value}`);
  return year * 12 + month - 1;
}

export function periodFromIndex(index: number) {
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

export function chargeMonths(assetClass: AssetClass, usefulLifeMonths: number) {
  return assetClass === "TOOL" ? Math.min(usefulLifeMonths, TOOL_MAX_ALLOCATION_MONTHS) : usefulLifeMonths;
}

export type DepreciableAsset = {
  cost: bigint;
  months: number;
  startDate: string;
  disposedDate?: string | null;
};

function accumulatedAfter(cost: bigint, months: number, charged: number) {
  if (charged <= 0) return 0n;
  if (charged >= months) return cost;
  return (cost / BigInt(months)) * BigInt(charged);
}

function chargedMonths(asset: DepreciableAsset, period: string) {
  const start = periodIndex(asset.startDate);
  const end = asset.disposedDate ? Math.min(periodIndex(asset.disposedDate) - start, asset.months) : asset.months;
  return Math.max(0, Math.min(periodIndex(period) - start + 1, end));
}

export function depreciationFor(asset: DepreciableAsset, period: string) {
  if (asset.months < 1) throw new RangeError("Thời gian khấu hao tối thiểu 1 tháng");
  if (asset.cost < 0n) throw new RangeError("Nguyên giá không được âm");
  const now = chargedMonths(asset, period);
  const before = chargedMonths(asset, periodFromIndex(periodIndex(period) - 1));
  const accumulated = accumulatedAfter(asset.cost, asset.months, now);
  return {
    amount: accumulated - accumulatedAfter(asset.cost, asset.months, before),
    accumulated,
    remaining: asset.cost - accumulated,
  };
}

export function periodCharge(asset: DepreciableAsset, period: string, posted: { sum: bigint; firstPeriod: string | null }) {
  const ideal = depreciationFor(asset, period);
  const openingPeriod = periodFromIndex(periodIndex(posted.firstPeriod ?? period) - 1);
  const opening = depreciationFor(asset, openingPeriod).accumulated;
  return { amount: ideal.accumulated - opening - posted.sum, accumulated: ideal.accumulated, remaining: ideal.remaining };
}

export function residualAt(asset: DepreciableAsset, date: string) {
  return depreciationFor({ ...asset, disposedDate: date }, date.slice(0, 7)).remaining;
}

export function depreciationSchedule(asset: DepreciableAsset) {
  const start = periodIndex(asset.startDate);
  const rows: { period: string; amount: bigint; accumulated: bigint; remaining: bigint }[] = [];
  for (let i = 0; i < asset.months; i++) {
    const period = periodFromIndex(start + i);
    const row = depreciationFor(asset, period);
    if (row.amount === 0n && asset.disposedDate && period >= asset.disposedDate.slice(0, 7)) break;
    rows.push({ period, ...row });
  }
  return rows;
}

export function formatSequenceCode(prefix: string, year: number, sequence: number) {
  return `${prefix}-${year}-${String(sequence).padStart(4, "0")}`;
}

export function countDiscrepancy(line: { result: CountResultValue | null; bookStatus: string }) {
  if (line.result === "MISSING") return "Thiếu so với sổ sách";
  if (line.result === "DAMAGED" && line.bookStatus !== "BROKEN") return "Hư hỏng, sổ sách ghi đang dùng";
  if (line.result === "FOUND" && line.bookStatus === "BROKEN") return "Sổ sách ghi hỏng, thực tế dùng tốt";
  return null;
}

type CountResultValue = "FOUND" | "DAMAGED" | "MISSING";
