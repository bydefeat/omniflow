import { eq, sql } from "drizzle-orm";

import { loadStepConfigs } from "@/modules/approvals/approvals.engine";
import { departments } from "@/modules/departments/departments.schema";
import { getOrganization, titleForRoles, vietnamToday } from "@/modules/documents/documents.service";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requestCounters, requestItems, requests } from "@/modules/requests/requests.schema";
import { formatRequestCode } from "@/modules/requests/requests.service";
import { createEnvelope } from "@/modules/signing/signing.service";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { computeLine, computeTotals } from "@/shared/libs/money.lib";

import { ASSET_BUY_TYPE } from "./assets.constant";
import { renderHandoverPdf } from "./assets.pdf";
import { assetEvents, assetHandoverItems, assetHandovers, assets } from "./assets.schema";
import { classifyAsset, formatAssetCode, formatHandoverCode } from "./assets.service";

const ITEMS = [
  { name: "Máy tính xách tay Dell Latitude 5450", unit: "Chiếc", quantity: "2", unitPrice: 32_500_000n, vatRate: "10" as const },
  { name: "Màn hình Dell 27 inch P2725H", unit: "Chiếc", quantity: "2", unitPrice: 6_200_000n, vatRate: "10" as const },
];

async function seedApprovedPurchase(requesterId: string, departmentId: string) {
  const [type] = await db.select().from(requestTypes).where(eq(requestTypes.code, ASSET_BUY_TYPE));
  if (!type) return null;
  const steps = await loadStepConfigs(db, type.id);
  return db.transaction(async (tx) => {
    const lines = ITEMS.map((item) => computeLine(item));
    const totals = computeTotals(lines);
    const [request] = await tx
      .insert(requests)
      .values({
        requesterId,
        requestTypeId: type.id,
        departmentId,
        title: "Mua máy tính và màn hình cho nhân sự mới phòng CNTT",
        reason: "Trang bị thiết bị làm việc cho 02 nhân sự mới tuyển",
        formData: { neededBy: vietnamToday(), supplier: "Công ty TNHH Thiết bị Tin học Hà Nội" },
      })
      .returning({ id: requests.id });
    const items = await tx
      .insert(requestItems)
      .values(
        ITEMS.map((item, i) => ({
          requestId: request.id,
          sortOrder: i + 1,
          name: item.name,
          unit: item.unit,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toString(),
          vatRate: item.vatRate,
          amount: lines[i].amount.toString(),
          taxAmount: lines[i].taxAmount.toString(),
          totalAmount: lines[i].totalAmount.toString(),
        })),
      )
      .returning({ id: requestItems.id, sortOrder: requestItems.sortOrder });
    const year = new Date().getFullYear();
    const [counter] = await tx
      .insert(requestCounters)
      .values({ year, lastNumber: 1 })
      .onConflictDoUpdate({ target: requestCounters.year, set: { lastNumber: sql`${requestCounters.lastNumber} + 1` } })
      .returning({ lastNumber: requestCounters.lastNumber });
    const submittedAt = new Date(Date.now() - 5 * 24 * 3_600_000);
    await tx
      .update(requests)
      .set({
        status: "APPROVED",
        code: formatRequestCode(year, counter.lastNumber),
        round: 1,
        submittedAt,
        subtotalAmount: totals.amount.toString(),
        taxAmount: totals.taxAmount.toString(),
        totalAmount: totals.totalAmount.toString(),
        snapshot: {
          formSchema: type.formSchema,
          hasLineItems: type.hasLineItems,
          slaHours: type.slaHours,
          allowOverBudget: type.allowOverBudget,
          requiresRequesterSignature: type.requiresRequesterSignature,
          steps,
          route: [],
        },
      })
      .where(eq(requests.id, request.id));
    return { requestId: request.id, itemIds: items.sort((a, b) => a.sortOrder - b.sortOrder).map((i) => i.id) };
  });
}

export async function seedAssets() {
  const [existing] = await db.select({ id: assets.id }).from(assets).limit(1);
  if (existing) {
    const rows = await db.select({ id: assets.sourceRequestId }).from(assets).where(sql`${assets.sourceRequestId} is not null`).limit(1);
    return { requestIds: rows.flatMap((r) => (r.id ? [r.id] : [])) };
  }
  const people = await db
    .select({ id: user.id, email: user.email, name: user.name, role: user.role, departmentId: user.departmentId, department: departments.name })
    .from(user)
    .innerJoin(departments, eq(departments.id, user.departmentId));
  const person = (email: string) => people.find((p) => p.email === email);
  const employee = person("nhanvien.it@omniflow.local");
  const employee2 = person("nhanvien2.it@omniflow.local");
  const office = person("hanhchinh@omniflow.local");
  if (!employee || !employee2 || !office) return { requestIds: [] };

  const purchase = await seedApprovedPurchase(employee.id, employee.departmentId);
  const year = new Date().getFullYear();
  const counters = { FIXED_ASSET: 0, TOOL: 0 };
  const records = [
    { name: ITEMS[0].name, category: "Máy tính, thiết bị CNTT", serial: "DL5450-7HX2K93", cost: "32500000", life: 36, holder: employee, item: 0 },
    { name: ITEMS[1].name, category: "Máy tính, thiết bị CNTT", serial: "CN-0P2725H-1189", cost: "6200000", life: 36, holder: employee, item: 1 },
    { name: "Máy photocopy Ricoh IM 2702", category: "Thiết bị văn phòng", serial: "RC2702-5521", cost: "48000000", life: 60, holder: office, item: null, since: "2024-07-15" },
    { name: "Máy chiếu Epson EB-X51", category: "Thiết bị văn phòng", serial: "EPX51-88213", cost: "14900000", life: 36, holder: office, item: null },
    { name: "Bàn họp gỗ 20 chỗ", category: "Nội thất văn phòng", serial: null, cost: "25000000", life: 96, holder: null, item: null },
  ];
  const created: { id: string; code: string; name: string; serial: string | null; cost: string; holderId: string | null }[] = [];
  await db.transaction(async (tx) => {
    for (const r of records) {
      const assetClass = classifyAsset(BigInt(r.cost), r.life);
      counters[assetClass] += 1;
      const [asset] = await tx
        .insert(assets)
        .values({
          code: formatAssetCode(assetClass, year, counters[assetClass]),
          name: r.name,
          category: r.category,
          serial: r.serial,
          purchaseDate: "since" in r && r.since ? r.since : vietnamToday(),
          cost: r.cost,
          usefulLifeMonths: r.life,
          assetClass,
          holderUserId: r.holder?.id ?? null,
          departmentId: r.holder?.departmentId ?? office.departmentId,
          status: r.holder ? "IN_USE" : "IN_STOCK",
          sourceRequestId: r.item != null ? (purchase?.requestId ?? null) : null,
          sourceItemId: r.item != null ? (purchase?.itemIds[r.item] ?? null) : null,
        })
        .returning({ id: assets.id, code: assets.code });
      await tx.insert(assetEvents).values({
        assetId: asset.id,
        action: "RECORDED",
        toUserId: r.holder?.id ?? null,
        actorId: office.id,
        note: r.holder ? "Ghi tăng và cấp phát" : "Ghi tăng, nhập kho",
      });
      created.push({ id: asset.id, code: asset.code, name: r.name, serial: r.serial, cost: r.cost, holderId: r.holder?.id ?? null });
    }
  });

  const monitor = created[1];
  const [{ n }] = await db.execute<{ n: number }>(sql`select nextval('asset_handover_seq')::int as n`);
  const code = formatHandoverCode(year, n);
  const reason = "Điều chuyển màn hình cho nhân sự mới phòng Công nghệ thông tin";
  const party = (p: typeof employee) => ({ name: p.name, title: titleForRoles(p.role), department: p.department });
  const pdf = await renderHandoverPdf({
    org: await getOrganization(db),
    code,
    createdAt: new Date(),
    giver: party(employee),
    receiver: party(employee2),
    reason,
    items: [{ code: monitor.code, name: monitor.name, serial: monitor.serial, condition: "Hoạt động tốt", cost: monitor.cost }],
  });
  const envelope = await createEnvelope(
    { id: office.id, name: office.name, email: office.email },
    {
      title: `Biên bản bàn giao tài sản ${code}`,
      note: reason,
      file: new File([new Uint8Array(pdf)], `bien-ban-ban-giao-${code}.pdf`, { type: "application/pdf" }),
      signers: [
        { userId: employee.id, stepOrder: 1, mode: "DIRECT", title: "Bên giao" },
        { userId: employee2.id, stepOrder: 2, mode: "DIRECT", title: "Bên nhận" },
      ],
    },
  );
  await db.transaction(async (tx) => {
    const [handover] = await tx
      .insert(assetHandovers)
      .values({
        code,
        fromUserId: employee.id,
        toUserId: employee2.id,
        toDepartmentId: employee2.departmentId,
        reason,
        envelopeId: envelope.id,
        createdById: office.id,
      })
      .returning({ id: assetHandovers.id });
    await tx.insert(assetHandoverItems).values({ handoverId: handover.id, assetId: monitor.id, condition: "Hoạt động tốt" });
    await tx.update(assets).set({ pendingHandoverId: handover.id }).where(eq(assets.id, monitor.id));
  });
  console.info("  + tài sản mẫu và biên bản bàn giao chờ ký");
  return { requestIds: purchase ? [purchase.requestId] : [] };
}
