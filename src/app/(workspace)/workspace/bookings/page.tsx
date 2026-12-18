import type { Metadata } from "next";

import { BookingsBoard } from "@/modules/bookings/components/bookings-board";
import {
  isOfficeManager,
  listResources,
  monthVehicleReport,
  monthVehicleTrips,
  myBookings,
  weekBookings,
} from "@/modules/bookings/bookings.query";
import { parseMonthParam, parseWeekParam, vnDate } from "@/modules/bookings/bookings.service";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Phòng họp & xe" };

export default async function BookingsPage({ searchParams }: PageProps<"/workspace/bookings">) {
  const { user } = await requireSession();
  const params = await searchParams;
  const week = parseWeekParam(params.week);
  const month = parseMonthParam(params.month);
  const manager = isOfficeManager(user.role);
  const [resources, bookings, mine, trips, report] = await Promise.all([
    listResources({ includeInactive: manager }),
    weekBookings(week),
    myBookings(user.id),
    manager ? monthVehicleTrips(month) : [],
    manager ? monthVehicleReport(month) : [],
  ]);
  return (
    <BookingsBoard
      week={week}
      today={vnDate(new Date())}
      viewerId={user.id}
      manager={manager}
      resources={resources}
      bookings={bookings}
      mine={mine}
      tab={typeof params.tab === "string" ? params.tab : undefined}
      month={month}
      trips={trips}
      report={report}
    />
  );
}
