import { and, eq, inArray, isNull } from "drizzle-orm";

import { requestTypes } from "@/modules/request-types/request-types.schema";
import type { FormField } from "@/modules/request-types/request-types.validation";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { LEAVE_FORM_KEYS, LEAVE_HALF_FIELDS, LEAVE_KINDS } from "./leave.constant";
import { holidays } from "./leave.schema";

const VIETNAM_HOLIDAYS: { date: string; name: string; confirmed: boolean }[] = [
  { date: "2026-01-01", name: "Tết Dương lịch", confirmed: true },
  { date: "2026-02-16", name: "Tết Nguyên đán Bính Ngọ (ngày cuối năm Ất Tỵ)", confirmed: true },
  { date: "2026-02-17", name: "Tết Nguyên đán Bính Ngọ (mùng 1)", confirmed: true },
  { date: "2026-02-18", name: "Tết Nguyên đán Bính Ngọ (mùng 2)", confirmed: true },
  { date: "2026-02-19", name: "Tết Nguyên đán Bính Ngọ (mùng 3)", confirmed: true },
  { date: "2026-02-20", name: "Tết Nguyên đán Bính Ngọ (mùng 4)", confirmed: true },
  { date: "2026-04-27", name: "Nghỉ bù Giỗ Tổ Hùng Vương (10/3 âm lịch rơi vào Chủ nhật 26/4)", confirmed: true },
  { date: "2026-04-30", name: "Ngày Chiến thắng", confirmed: true },
  { date: "2026-05-01", name: "Ngày Quốc tế Lao động", confirmed: true },
  { date: "2026-09-01", name: "Quốc khánh (ngày liền kề)", confirmed: true },
  { date: "2026-09-02", name: "Quốc khánh", confirmed: true },
  { date: "2026-11-24", name: "Ngày Văn hóa Việt Nam", confirmed: true },
  { date: "2027-01-01", name: "Tết Dương lịch", confirmed: true },
  { date: "2027-02-05", name: "Tết Nguyên đán Đinh Mùi (dự kiến, chờ thông báo chính thức)", confirmed: false },
  { date: "2027-02-08", name: "Tết Nguyên đán Đinh Mùi (dự kiến, chờ thông báo chính thức)", confirmed: false },
  { date: "2027-02-09", name: "Tết Nguyên đán Đinh Mùi (dự kiến, chờ thông báo chính thức)", confirmed: false },
  { date: "2027-02-10", name: "Tết Nguyên đán Đinh Mùi (dự kiến, chờ thông báo chính thức)", confirmed: false },
  { date: "2027-02-11", name: "Tết Nguyên đán Đinh Mùi (dự kiến, chờ thông báo chính thức)", confirmed: false },
  { date: "2027-04-16", name: "Giỗ Tổ Hùng Vương (dự kiến 10/3 âm lịch)", confirmed: false },
  { date: "2027-04-30", name: "Ngày Chiến thắng", confirmed: true },
  { date: "2027-05-03", name: "Nghỉ bù Ngày Quốc tế Lao động (1/5 rơi vào thứ Bảy)", confirmed: true },
  { date: "2027-09-02", name: "Quốc khánh", confirmed: true },
  { date: "2027-09-03", name: "Quốc khánh (ngày liền kề)", confirmed: true },
  { date: "2027-11-24", name: "Ngày Văn hóa Việt Nam", confirmed: true },
];

const DEMO_HIRED_ON: Record<string, string> = {
  "ceo@omniflow.local": "2014-03-03",
  "cfo@omniflow.local": "2016-09-05",
  "truongphong.it@omniflow.local": "2018-05-14",
  "ketoan@omniflow.local": "2019-02-11",
  "nhanvien.it@omniflow.local": "2021-06-01",
  "phophong.it@omniflow.local": "2020-10-01",
  "ketoan2@omniflow.local": "2022-03-07",
  "nhanvien2.it@omniflow.local": "2023-08-14",
  "nhanvien.moi@omniflow.local": "2026-07-01",
};

export async function seedHolidays() {
  await db.insert(holidays).values(VIETNAM_HOLIDAYS).onConflictDoNothing();
}

function upgradeLeaveForm(fields: FormField[]): FormField[] {
  const missingHalves = LEAVE_HALF_FIELDS.filter((half) => !fields.some((f) => f.key === half.key));
  return fields.flatMap((field) => {
    if (field.key === LEAVE_FORM_KEYS.kind && field.type === "select") {
      const options = [...new Set([...(field.options ?? []), ...LEAVE_KINDS.map((k) => k.value)])];
      return [{ ...field, options }];
    }
    if (field.key === LEAVE_FORM_KEYS.handover && field.type === "text") return [{ ...field, type: "user" }];
    if (field.key === LEAVE_FORM_KEYS.dates) return [field, ...missingHalves];
    return [field];
  });
}

export async function seedLeave() {
  const [leave] = await db.select().from(requestTypes).where(eq(requestTypes.code, "LEAVE"));
  if (leave) {
    const formSchema = upgradeLeaveForm(leave.formSchema);
    if (JSON.stringify(formSchema) !== JSON.stringify(leave.formSchema)) {
      await db.update(requestTypes).set({ formSchema }).where(eq(requestTypes.id, leave.id));
      console.info("  ~ cập nhật biểu mẫu LEAVE");
    }
  }
  const people = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(inArray(user.email, Object.keys(DEMO_HIRED_ON)), isNull(user.hiredOn)));
  for (const person of people) {
    await db.update(user).set({ hiredOn: DEMO_HIRED_ON[person.email] }).where(eq(user.id, person.id));
  }
}
