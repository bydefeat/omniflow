import { eq } from "drizzle-orm";

import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { ensureBookingGuards } from "./bookings.guards";
import { bookingResources, bookings } from "./bookings.schema";
import { addDays, vnDate, vnStartOfDay } from "./bookings.service";

const RESOURCES = [
  { kind: "ROOM" as const, name: "Phòng họp Hoàng Sa", capacity: 20, location: "Tầng 5" },
  { kind: "ROOM" as const, name: "Phòng họp Trường Sa", capacity: 10, location: "Tầng 5" },
  { kind: "ROOM" as const, name: "Phòng họp nhỏ 3A", capacity: 6, location: "Tầng 3" },
  { kind: "VEHICLE" as const, name: "Toyota Innova", capacity: 7, plate: "30H-123.45", driverName: "Nguyễn Văn Tài" },
  { kind: "VEHICLE" as const, name: "Ford Transit", capacity: 16, plate: "30K-678.90", driverName: "Trần Văn Lực" },
];

export async function seedBookings(demo: boolean) {
  await ensureBookingGuards(db);
  if (!demo) return;
  await db.insert(bookingResources).values(RESOURCES).onConflictDoNothing();
  const [existing] = await db.select({ id: bookings.id }).from(bookings).limit(1);
  if (existing) return;
  const rooms = await db.select().from(bookingResources).where(eq(bookingResources.kind, "ROOM"));
  const byName = (name: string) => rooms.find((r) => r.name === name)!.id;
  const people = await db.select({ id: user.id, email: user.email }).from(user);
  const idOf = (email: string) => people.find((p) => p.email === email)?.id;
  const itLead = idOf("truongphong.it@omniflow.local");
  const cfo = idOf("cfo@omniflow.local");
  const employee = idOf("nhanvien.it@omniflow.local");
  if (!itLead || !cfo || !employee) return;
  const tomorrow = addDays(vnDate(new Date()), 1);
  const at = (day: string, hour: number) => new Date(vnStartOfDay(day).getTime() + hour * 3_600_000);
  await db.insert(bookings).values([
    { resourceId: byName("Phòng họp Hoàng Sa"), userId: cfo, title: "Họp giao ban tuần", startsAt: at(tomorrow, 8.5), endsAt: at(tomorrow, 10), attendees: 15, status: "CONFIRMED" },
    { resourceId: byName("Phòng họp Trường Sa"), userId: itLead, title: "Rà soát kế hoạch triển khai hệ thống", startsAt: at(tomorrow, 14), endsAt: at(tomorrow, 16), attendees: 8, status: "CONFIRMED" },
    { resourceId: byName("Phòng họp nhỏ 3A"), userId: employee, title: "Phỏng vấn ứng viên lập trình viên", startsAt: at(addDays(tomorrow, 1), 9), endsAt: at(addDays(tomorrow, 1), 10.5), attendees: 3, status: "CONFIRMED" },
  ]);
  console.info("  + lịch phòng họp mẫu");
}
