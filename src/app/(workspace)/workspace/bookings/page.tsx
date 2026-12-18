import type { Metadata } from "next";

import { BookingsBoard } from "@/modules/bookings/components/bookings-board";
import { isOfficeManager, listResources, myBookings, weekBookings } from "@/modules/bookings/bookings.query";
import { parseWeekParam, vnDate } from "@/modules/bookings/bookings.service";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Phòng họp & xe" };

export default async function BookingsPage({ searchParams }: PageProps<"/workspace/bookings">) {
  const { user } = await requireSession();
  const week = parseWeekParam((await searchParams).week);
  const manager = isOfficeManager(user.role);
  const [resources, bookings, mine] = await Promise.all([
    listResources({ includeInactive: manager }),
    weekBookings(week),
    myBookings(user.id),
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
    />
  );
}
