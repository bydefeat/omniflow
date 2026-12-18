export const CONSENT_STATEMENT =
  "Tôi đã đọc toàn bộ nội dung và chịu trách nhiệm trước pháp luật về văn bản này";

export const SIGNING_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const SIGNING_ACCEPT = ".pdf,.doc,.docx,.odt,.rtf,.png,.jpg,.jpeg";
export const MIN_SLOT_SIZE = { width: 80, height: 40 };

export const ENVELOPE_STATUS_META = {
  IN_PROGRESS: { label: "Đang trình ký", color: "processing" },
  REFUSED: { label: "Bị từ chối", color: "error" },
  COMPLETED: { label: "Đã ký xong", color: "success" },
  CANCELLED: { label: "Đã hủy", color: "default" },
} as const;

export const SIGNER_STATUS_META = {
  WAITING: { label: "Chưa đến lượt", color: "default" },
  PENDING: { label: "Chờ ký", color: "processing" },
  SIGNED: { label: "Đã ký", color: "success" },
  REFUSED: { label: "Từ chối", color: "error" },
} as const;

export const EVENT_LABELS = {
  CREATED: "Tạo và trình ký",
  SIGNED: "Ký số",
  REFUSED: "Từ chối ký",
  RESUBMITTED: "Trình lại bản mới",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Hủy trình ký",
} as const;

export const MODE_LABELS = {
  DIRECT: "Ký trực tiếp",
  KT: "KT. (ký thay)",
  TL: "TL. (thừa lệnh)",
  TUQ: "TUQ. (thừa ủy quyền)",
} as const;
