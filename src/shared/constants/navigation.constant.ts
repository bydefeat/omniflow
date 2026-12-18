import {
  ApartmentOutlined,
  AuditOutlined,
  BarChartOutlined,
  BankOutlined,
  BookOutlined,
  CalendarOutlined,
  ContainerOutlined,
  LaptopOutlined,
  BellOutlined,
  DollarOutlined,
  FundOutlined,
  ReconciliationOutlined,
  WalletOutlined,
  DashboardOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  HistoryOutlined,
  HomeOutlined,
  InboxOutlined,
  PlusCircleOutlined,
  ProfileOutlined,
  ReadOutlined,
  SafetyCertificateOutlined,
  ShopOutlined,
  SignatureOutlined,
  SendOutlined,
  SwapOutlined,
  TeamOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { createElement, type ReactNode } from "react";

export type NavAccess = "approvals" | "delegations" | "finance" | "manager";

export type NavItem = {
  key: string;
  label: string;
  href: string;
  icon: ReactNode;
  access?: NavAccess;
};

export type NavGroup = {
  key: string;
  label: string | null;
  items: NavItem[];
};

export const WORKSPACE_NAV: NavItem[] = [
  {
    key: "dashboard",
    label: "Tổng quan",
    href: "/workspace/dashboard",
    icon: createElement(HomeOutlined),
  },
  {
    key: "unit-overview",
    label: "Tổng quan đơn vị",
    href: "/workspace/unit",
    icon: createElement(BarChartOutlined),
    access: "manager",
  },
  {
    key: "requests",
    label: "Đơn của tôi",
    href: "/workspace/requests",
    icon: createElement(FileTextOutlined),
  },
  {
    key: "new-request",
    label: "Tạo đề xuất",
    href: "/workspace/requests/new",
    icon: createElement(PlusCircleOutlined),
  },
  {
    key: "approvals",
    label: "Chờ tôi duyệt",
    href: "/workspace/approvals",
    icon: createElement(AuditOutlined),
    access: "approvals",
  },
  {
    key: "approval-history",
    label: "Lịch sử duyệt",
    href: "/workspace/approvals/history",
    icon: createElement(HistoryOutlined),
    access: "approvals",
  },
  {
    key: "delegations",
    label: "Ủy quyền",
    href: "/workspace/delegations",
    icon: createElement(SwapOutlined),
    access: "delegations",
  },
  {
    key: "outgoing-documents",
    label: "Văn bản đi",
    href: "/workspace/documents/outgoing",
    icon: createElement(SendOutlined),
  },
  {
    key: "incoming-documents",
    label: "Văn bản đến",
    href: "/workspace/documents/incoming",
    icon: createElement(InboxOutlined),
  },
  {
    key: "signing",
    label: "Trình ký",
    href: "/workspace/signing",
    icon: createElement(SignatureOutlined),
  },
  {
    key: "bookings",
    label: "Phòng họp & xe",
    href: "/workspace/bookings",
    icon: createElement(CalendarOutlined),
  },
  {
    key: "assets",
    label: "Tài sản",
    href: "/workspace/assets",
    icon: createElement(LaptopOutlined),
  },
  {
    key: "records",
    label: "Hồ sơ lưu trữ",
    href: "/workspace/records",
    icon: createElement(ContainerOutlined),
  },
  {
    key: "finance-payables",
    label: "Hàng chờ chi",
    href: "/workspace/finance/payables",
    icon: createElement(DollarOutlined),
    access: "finance",
  },
  {
    key: "finance-vouchers",
    label: "Sổ phiếu chi",
    href: "/workspace/finance/vouchers",
    icon: createElement(FileTextOutlined),
    access: "finance",
  },
  {
    key: "finance-ledger",
    label: "Sổ cái",
    href: "/workspace/finance/ledger",
    icon: createElement(BookOutlined),
    access: "finance",
  },
  {
    key: "finance-budgets",
    label: "Ngân sách",
    href: "/workspace/finance/budgets",
    icon: createElement(FundOutlined),
    access: "finance",
  },
  {
    key: "finance-advances",
    label: "Tạm ứng",
    href: "/workspace/finance/advances",
    icon: createElement(WalletOutlined),
    access: "finance",
  },
  {
    key: "finance-suppliers",
    label: "Nhà cung cấp",
    href: "/workspace/finance/suppliers",
    icon: createElement(ShopOutlined),
    access: "finance",
  },
  {
    key: "finance-reconciliation",
    label: "Đối soát tiền",
    href: "/workspace/finance/reconciliation",
    icon: createElement(ReconciliationOutlined),
    access: "finance",
  },
  {
    key: "bank-account",
    label: "Tài khoản nhận tiền",
    href: "/workspace/finance/bank-account",
    icon: createElement(BankOutlined),
  },
  {
    key: "notifications",
    label: "Thông báo",
    href: "/workspace/notifications",
    icon: createElement(BellOutlined),
  },
  {
    key: "profile",
    label: "Hồ sơ",
    href: "/workspace/profile",
    icon: createElement(UserOutlined),
  },
];

export const WORKSPACE_TAB_KEYS = [
  "dashboard",
  "requests",
  "new-request",
  "approvals",
] as const;

export const ADMINISTRATOR_NAV: NavGroup[] = [
  {
    key: "overview",
    label: null,
    items: [
      {
        key: "overview",
        label: "Tổng quan",
        href: "/administrator",
        icon: createElement(DashboardOutlined),
      },
    ],
  },
  {
    key: "organization",
    label: "Tổ chức",
    items: [
      {
        key: "departments",
        label: "Phòng ban",
        href: "/administrator/departments",
        icon: createElement(ApartmentOutlined),
      },
      {
        key: "users",
        label: "Người dùng",
        href: "/administrator/users",
        icon: createElement(TeamOutlined),
      },
      {
        key: "admin-leave",
        label: "Nghỉ phép & ngày lễ",
        href: "/administrator/leave",
        icon: createElement(CalendarOutlined),
      },
      {
        key: "documents",
        label: "Văn thư",
        href: "/administrator/documents",
        icon: createElement(ReadOutlined),
      },
    ],
  },
  {
    key: "workflow",
    label: "Quy trình",
    items: [
      {
        key: "request-types",
        label: "Loại đơn & bước duyệt",
        href: "/administrator/request-types",
        icon: createElement(ProfileOutlined),
      },
      {
        key: "approval-limits",
        label: "Hạn mức phê duyệt",
        href: "/administrator/approval-limits",
        icon: createElement(DollarOutlined),
      },
      {
        key: "admin-finance",
        label: "Cấu hình tài chính",
        href: "/administrator/finance",
        icon: createElement(DollarOutlined),
      },
      {
        key: "admin-delegations",
        label: "Ủy quyền",
        href: "/administrator/delegations",
        icon: createElement(SwapOutlined),
      },
      {
        key: "admin-signatures",
        label: "Chữ ký số",
        href: "/administrator/signatures",
        icon: createElement(SignatureOutlined),
      },
    ],
  },
  {
    key: "monitoring",
    label: "Giám sát",
    items: [
      {
        key: "all-requests",
        label: "Đơn yêu cầu",
        href: "/administrator/requests",
        icon: createElement(FileSearchOutlined),
      },
      {
        key: "reports",
        label: "Báo cáo",
        href: "/administrator/reports",
        icon: createElement(BarChartOutlined),
      },
      {
        key: "audit-log",
        label: "Nhật ký quản trị",
        href: "/administrator/audit-log",
        icon: createElement(SafetyCertificateOutlined),
      },
    ],
  },
];
