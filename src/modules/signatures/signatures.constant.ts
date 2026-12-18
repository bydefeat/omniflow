export const ORGANIZATION_NAME = "Công ty Cổ phần OmniFlow";
export const ORGANIZATION_SHORT_NAME = "OmniFlow";
export const ROOT_CA_NAME = "OmniFlow Root CA";

export const PIN_PATTERN = /^\d{6,8}$/;
export const PIN_HINT = "Mã PIN gồm 6–8 chữ số";
export const PIN_MAX_ATTEMPTS = 5;
export const PIN_LOCK_MINUTES = 15;
export const CERTIFICATE_YEARS = 2;
export const SIGNED_AT_TOLERANCE_MS = 5 * 60_000;

export const SIGNATURE_IMAGE_MAX_BYTES = 512 * 1024;
export const SIGNATURE_IMAGE_MIN_SIDE = 50;
export const SIGNATURE_IMAGE_MAX_SIDE = 2000;

export const CERTIFICATE_STATUS_LABELS = { ACTIVE: "Đang hiệu lực", REVOKED: "Đã thu hồi" } as const;
export const CERTIFICATE_KIND_LABELS = { PERSON: "Cá nhân", ORGANIZATION: "Tổ chức (con dấu)" } as const;
