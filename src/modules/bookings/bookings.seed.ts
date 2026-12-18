import { eq } from "drizzle-orm";
import { uuidv7 } from "uuidv7";

import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";

import { bookingResources, bookings, vehicleTrips } from "./bookings.schema";
import { addDays, vnDate, vnStartOfDay } from "./bookings.service";

const RESOURCES = [
  { kind: "ROOM" as const, name: "Phòng họp Hoàng Sa", capacity: 20, location: "Tầng 5" },
  { kind: "ROOM" as const, name: "Phòng họp Trường Sa", capacity: 10, location: "Tầng 5" },
  { kind: "ROOM" as const, name: "Phòng họp nhỏ 3A", capacity: 6, location: "Tầng 3" },
  { kind: "VEHICLE" as const, name: "Toyota Innova", capacity: 7, plate: "30H-123.45", driverName: "Nguyễn Văn Tài" },
  { kind: "VEHICLE" as const, name: "Ford Transit", capacity: 16, plate: "30K-678.90", driverName: "Trần Văn Lực" },
];

const at = (day: string, hour: number) => new Date(vnStartOfDay(day).getTime() + hour * 3_600_000);

async function seedTrip(employee: string, office: string) {
  const [existing] = await db.select({ id: vehicleTrips.id }).from(vehicleTrips).limit(1);
  if (existing) return;
  const [car] = await db.select().from(bookingResources).where(eq(bookingResources.name, "Toyota Innova"));
  if (!car) return;
  const day = addDays(vnDate(new Date()), -3);
  const [booking] = await db
    .insert(bookings)
    .values({
      resourceId: car.id,
      userId: employee,
      title: "Khảo sát hạ tầng mạng tại chi nhánh",
      startsAt: at(day, 8),
      endsAt: at(day, 12),
      attendees: 3,
      destination: "Chi nhánh Bắc Ninh",
      status: "CONFIRMED",
    })
    .returning({ id: bookings.id });
  await db.insert(vehicleTrips).values({
    bookingId: booking.id,
    code: `LĐX-${day.slice(0, 4)}-0001`,
    driverName: car.driverName ?? "Nguyễn Văn Tài",
    driverPhone: "0912345678",
    dispatchedById: office,
    dispatchedAt: at(addDays(day, -1), 16),
    odometerStart: 45210,
    odometerEnd: 45298,
    actualStart: at(day, 8.1),
    actualEnd: at(day, 11.75),
    fuelCost: "350000",
    tollCost: "70000",
    loggedById: employee,
    loggedAt: at(day, 12),
  });
  console.info("  + chuyến xe mẫu có lệnh điều xe và nhật trình");
}

export async function seedBookings() {
  await db.insert(bookingResources).values(RESOURCES).onConflictDoNothing();
  const people = await db.select({ id: user.id, email: user.email }).from(user);
  const idOf = (email: string) => people.find((p) => p.email === email)?.id;
  const itLead = idOf("truongphong.it@omniflow.local");
  const cfo = idOf("cfo@omniflow.local");
  const employee = idOf("nhanvien.it@omniflow.local");
  const office = idOf("hanhchinh@omniflow.local");
  if (!itLead || !cfo || !employee) return;
  if (office) await seedTrip(employee, office);
  const [existing] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(bookingResources, eq(bookingResources.id, bookings.resourceId))
    .where(eq(bookingResources.kind, "ROOM"))
    .limit(1);
  if (existing) return;
  const rooms = await db.select().from(bookingResources).where(eq(bookingResources.kind, "ROOM"));
  const byName = (name: string) => rooms.find((r) => r.name === name)!.id;
  const tomorrow = addDays(vnDate(new Date()), 1);
  const seriesId = uuidv7();
  await db.insert(bookings).values([
    ...[0, 7, 14, 21].map((offset) => ({
      resourceId: byName("Phòng họp Hoàng Sa"),
      userId: cfo,
      title: "Họp giao ban tuần",
      startsAt: at(addDays(tomorrow, offset), 8.5),
      endsAt: at(addDays(tomorrow, offset), 10),
      attendees: 15,
      status: "CONFIRMED" as const,
      seriesId,
    })),
    { resourceId: byName("Phòng họp Trường Sa"), userId: itLead, title: "Rà soát kế hoạch triển khai hệ thống", startsAt: at(tomorrow, 14), endsAt: at(tomorrow, 16), attendees: 8, status: "CONFIRMED" },
    { resourceId: byName("Phòng họp nhỏ 3A"), userId: employee, title: "Phỏng vấn ứng viên lập trình viên", startsAt: at(addDays(tomorrow, 1), 9), endsAt: at(addDays(tomorrow, 1), 10.5), attendees: 3, status: "CONFIRMED" },
  ]);
  console.info("  + lịch phòng họp mẫu");
}
