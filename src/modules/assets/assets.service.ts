import {
  ASSET_CLASS_META,
  type AssetClass,
  FIXED_ASSET_MIN_COST,
  FIXED_ASSET_MIN_LIFE_MONTHS,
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
