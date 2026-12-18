import { ensureFinanceGuards } from "@/modules/finance/finance.guards";
import { db } from "@/shared/libs/db.lib";

ensureFinanceGuards(db).then(() => {
  console.info("Đã áp dụng trigger bảo vệ dữ liệu tài chính");
  process.exit(0);
});
