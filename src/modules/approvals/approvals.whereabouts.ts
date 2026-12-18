import { OUTGOING_STATUS_META, type OutgoingStatus } from "@/modules/documents/documents.constant";
import type { RequestStatus } from "@/modules/requests/requests.constant";
import { ROLE_LABELS } from "@/shared/constants/role.constant";

export type WaitingRow = {
  requestId: string;
  stepName: string;
  approverId: string | null;
  approverName: string | null;
  approverRole: string | null;
  waitingSeconds: number;
  dueAt: Date;
  overdue: boolean;
};

export type RequestState = {
  id: string;
  status: RequestStatus;
  paymentStatus: string | null;
  requesterName: string;
  updatedSeconds: number;
  completedSeconds: number | null;
  document: {
    status: OutgoingStatus;
    updatedSeconds: number;
    drafterName: string;
    reviewerName: string | null;
    signerName: string;
  } | null;
};

export type Whereabouts = {
  stage: string;
  holders: string[];
  waitingSeconds: number | null;
  dueAt: Date | null;
  overdue: boolean;
};

const CLERK = "Văn thư";

function documentHolder(document: NonNullable<RequestState["document"]>) {
  switch (document.status) {
    case "DRAFT":
      return document.drafterName;
    case "REVIEWING":
      return document.reviewerName ?? CLERK;
    case "SIGNING":
      return document.signerName;
    default:
      return CLERK;
  }
}

export function buildWhereabouts(
  request: RequestState,
  waiting: WaitingRow[],
  delegates: { delegatorId: string; delegateName: string }[],
): Whereabouts | null {
  if (request.status === "IN_REVIEW") {
    const rows = waiting.filter((w) => w.requestId === request.id);
    if (rows.length === 0) return null;
    const holders = rows.map((row) => {
      const name = row.approverName ?? (row.approverRole ? (ROLE_LABELS[row.approverRole as keyof typeof ROLE_LABELS] ?? row.approverRole) : "Chưa có người nhận");
      const acting = delegates.filter((d) => d.delegatorId === row.approverId).map((d) => d.delegateName);
      return acting.length ? `${name} (ủy quyền: ${acting.join(", ")})` : name;
    });
    return {
      stage: [...new Set(rows.map((r) => r.stepName))].join(" + "),
      holders: [...new Set(holders)],
      waitingSeconds: Math.max(...rows.map((r) => r.waitingSeconds)),
      dueAt: rows.reduce((min, r) => (r.dueAt < min ? r.dueAt : min), rows[0].dueAt),
      overdue: rows.some((r) => r.overdue),
    };
  }
  if (request.status === "RETURNED") {
    return {
      stage: "Chờ người đề xuất bổ sung",
      holders: [request.requesterName],
      waitingSeconds: request.updatedSeconds,
      dueAt: null,
      overdue: false,
    };
  }
  if (request.status === "APPROVED") {
    const document = request.document;
    if (document && !["ISSUED", "RECALLED", "CANCELLED"].includes(document.status)) {
      return {
        stage: OUTGOING_STATUS_META[document.status].label,
        holders: [documentHolder(document)],
        waitingSeconds: document.updatedSeconds,
        dueAt: null,
        overdue: false,
      };
    }
    if (request.paymentStatus === "UNPAID" || request.paymentStatus === "PARTIALLY_PAID") {
      return {
        stage: request.paymentStatus === "UNPAID" ? "Chờ chi tiền" : "Đang chi tiền (đã chi một phần)",
        holders: ["Phòng Kế toán"],
        waitingSeconds: request.completedSeconds,
        dueAt: null,
        overdue: false,
      };
    }
  }
  return null;
}
