import { readPage, readParam } from "@/shared/libs/list-params.lib";

export type RequestStatus = "DRAFT" | "IN_REVIEW" | "RETURNED" | "APPROVED" | "COMPLETED" | "REJECTED" | "CANCELLED";

export const REQUEST_STATUS_META: Record<RequestStatus, { label: string; color: string }> = {
  DRAFT: { label: "Nháp", color: "default" },
  IN_REVIEW: { label: "Đang duyệt", color: "processing" },
  RETURNED: { label: "Bị trả lại", color: "warning" },
  APPROVED: { label: "Đã duyệt", color: "success" },
  COMPLETED: { label: "Hoàn tất", color: "green" },
  REJECTED: { label: "Từ chối", color: "error" },
  CANCELLED: { label: "Đã hủy", color: "default" },
};

export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export const ATTACHMENT_MAX_COUNT = 20;

export function readRequestFilters(params: Record<string, string | string[] | undefined>) {
  const status = readParam(params, "status");
  return {
    q: readParam(params, "q"),
    status: status && Object.hasOwn(REQUEST_STATUS_META, status) ? (status as RequestStatus) : undefined,
    typeId: readParam(params, "typeId"),
    page: readPage(params),
  };
}
