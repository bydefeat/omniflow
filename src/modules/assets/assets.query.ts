import { and, asc, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { departments } from "@/modules/departments/departments.schema";
import { outgoingDocuments } from "@/modules/documents/documents.schema";
import { requestTypes } from "@/modules/request-types/request-types.schema";
import { requestItems, requests } from "@/modules/requests/requests.schema";
import { signingEnvelopes } from "@/modules/signing/signing.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { parseRoles } from "@/shared/libs/role.lib";

import { ASSET_BUY_TYPE, ASSET_MANAGER_ROLES, DIRECTOR_ROLES } from "./assets.constant";
import {
  assetDepreciationLines,
  assetDepreciationRuns,
  assetDisposals,
  assetEvents,
  assetHandoverItems,
  assetHandovers,
  assetInventories,
  assetInventoryLines,
  assets,
} from "./assets.schema";
import { chargeMonths, depreciationSchedule, unitsAvailable } from "./assets.service";

export type AssetActor = { id: string; role?: string | null; departmentId: string };

export const isAssetManager = (role: string | null | undefined) =>
  parseRoles(role).some((r) => (ASSET_MANAGER_ROLES as readonly string[]).includes(r));

const hasAnyRole = (role: string | null | undefined, roles: readonly string[]) => parseRoles(role).some((r) => roles.includes(r));

export const canPostDepreciation = (role: string | null | undefined) => hasAnyRole(role, ["accountant", "chief_accountant", "admin"]);

export const isDirector = (role: string | null | undefined) => hasAnyRole(role, DIRECTOR_ROLES);

export function depreciableOf(asset: {
  cost: string;
  usefulLifeMonths: number;
  assetClass: "FIXED_ASSET" | "TOOL";
  purchaseDate: string;
  disposedAt: string | null;
}) {
  return {
    cost: BigInt(asset.cost),
    months: chargeMonths(asset.assetClass, asset.usefulLifeMonths),
    startDate: asset.purchaseDate,
    disposedDate: asset.disposedAt,
  };
}

export async function headedDepartmentIds(userId: string) {
  const rows = await db.select({ id: departments.id }).from(departments).where(eq(departments.headId, userId));
  return rows.map((r) => r.id);
}

async function visibility(me: AssetActor): Promise<SQL | undefined> {
  if (isAssetManager(me.role)) return undefined;
  const headed = await headedDepartmentIds(me.id);
  return or(eq(assets.holderUserId, me.id), headed.length ? inArray(assets.departmentId, headed) : undefined);
}

const holder = alias(user, "holder");

export type AssetScope = "mine" | "all";

export async function listAssets(me: AssetActor, scope: AssetScope) {
  const where = scope === "mine" ? eq(assets.holderUserId, me.id) : await visibility(me);
  return db
    .select({
      id: assets.id,
      code: assets.code,
      name: assets.name,
      category: assets.category,
      serial: assets.serial,
      purchaseDate: assets.purchaseDate,
      cost: assets.cost,
      usefulLifeMonths: assets.usefulLifeMonths,
      assetClass: assets.assetClass,
      status: assets.status,
      holderUserId: assets.holderUserId,
      holderName: holder.name,
      departmentName: departments.name,
      pendingHandoverId: assets.pendingHandoverId,
      sourceRequestCode: requests.code,
    })
    .from(assets)
    .leftJoin(holder, eq(holder.id, assets.holderUserId))
    .leftJoin(departments, eq(departments.id, assets.departmentId))
    .leftJoin(requests, eq(requests.id, assets.sourceRequestId))
    .where(where)
    .orderBy(desc(assets.createdAt), desc(assets.code));
}

export type AssetRow = Awaited<ReturnType<typeof listAssets>>[number];

export async function canViewAsset(assetId: string, me: AssetActor) {
  const [row] = await db.select({ id: assets.id }).from(assets).where(and(eq(assets.id, assetId), await visibility(me)));
  if (row) return true;
  const [involved] = await db
    .select({ id: assetEvents.id })
    .from(assetEvents)
    .where(and(eq(assetEvents.assetId, assetId), or(eq(assetEvents.fromUserId, me.id), eq(assetEvents.toUserId, me.id))))
    .limit(1);
  return Boolean(involved);
}

const fromUser = alias(user, "from_user");
const toUser = alias(user, "to_user");
const actor = alias(user, "actor");

export async function getAssetDetail(assetId: string) {
  const [asset] = await db
    .select({
      asset: assets,
      holderName: holder.name,
      departmentName: departments.name,
      sourceRequestCode: requests.code,
    })
    .from(assets)
    .leftJoin(holder, eq(holder.id, assets.holderUserId))
    .leftJoin(departments, eq(departments.id, assets.departmentId))
    .leftJoin(requests, eq(requests.id, assets.sourceRequestId))
    .where(eq(assets.id, assetId));
  if (!asset) return null;
  const events = await db
    .select({
      id: assetEvents.id,
      action: assetEvents.action,
      fromName: fromUser.name,
      toName: toUser.name,
      actorName: actor.name,
      note: assetEvents.note,
      createdAt: assetEvents.createdAt,
      envelopeId: assetHandovers.envelopeId,
    })
    .from(assetEvents)
    .leftJoin(fromUser, eq(fromUser.id, assetEvents.fromUserId))
    .leftJoin(toUser, eq(toUser.id, assetEvents.toUserId))
    .innerJoin(actor, eq(actor.id, assetEvents.actorId))
    .leftJoin(assetHandovers, eq(assetHandovers.id, assetEvents.handoverId))
    .where(eq(assetEvents.assetId, assetId))
    .orderBy(asc(assetEvents.createdAt));
  return { ...asset, events };
}

export type AssetDetail = NonNullable<Awaited<ReturnType<typeof getAssetDetail>>>;

export async function listHandovers(me: AssetActor) {
  const manager = isAssetManager(me.role);
  const rows = await db
    .select({
      id: assetHandovers.id,
      code: assetHandovers.code,
      status: assetHandovers.status,
      reason: assetHandovers.reason,
      fromName: fromUser.name,
      toName: toUser.name,
      createdById: assetHandovers.createdById,
      envelopeId: assetHandovers.envelopeId,
      envelopeStatus: signingEnvelopes.status,
      createdAt: assetHandovers.createdAt,
      completedAt: assetHandovers.completedAt,
      assetCount: sql<number>`(select count(*)::int from ${assetHandoverItems} where ${assetHandoverItems.handoverId} = ${assetHandovers.id})`,
    })
    .from(assetHandovers)
    .innerJoin(fromUser, eq(fromUser.id, assetHandovers.fromUserId))
    .innerJoin(toUser, eq(toUser.id, assetHandovers.toUserId))
    .leftJoin(signingEnvelopes, eq(signingEnvelopes.id, assetHandovers.envelopeId))
    .where(
      manager
        ? undefined
        : or(eq(assetHandovers.fromUserId, me.id), eq(assetHandovers.toUserId, me.id), eq(assetHandovers.createdById, me.id)),
    )
    .orderBy(desc(assetHandovers.createdAt))
    .limit(200);
  return rows;
}

export type HandoverRow = Awaited<ReturnType<typeof listHandovers>>[number];

export async function listIntakeCandidates() {
  const items = await db
    .select({
      itemId: requestItems.id,
      requestId: requests.id,
      requestCode: requests.code,
      requestTitle: requests.title,
      requestStatus: requests.status,
      requesterId: requests.requesterId,
      departmentId: requests.departmentId,
      name: requestItems.name,
      unit: requestItems.unit,
      quantity: requestItems.quantity,
      approvedQuantity: requestItems.approvedQuantity,
      unitPrice: requestItems.unitPrice,
      approvedUnitPrice: requestItems.approvedUnitPrice,
      vatRate: requestItems.vatRate,
      recorded: sql<number>`(select count(*)::int from ${assets} where ${assets.sourceItemId} = ${requestItems.id})`,
    })
    .from(requestItems)
    .innerJoin(requests, eq(requests.id, requestItems.requestId))
    .innerJoin(requestTypes, eq(requestTypes.id, requests.requestTypeId))
    .where(and(eq(requestTypes.code, ASSET_BUY_TYPE), inArray(requests.status, ["APPROVED", "COMPLETED"])))
    .orderBy(desc(requests.submittedAt), asc(requestItems.sortOrder));
  return items.map((item) => ({ ...item, available: unitsAvailable(item, item.recorded) })).filter((item) => item.available > 0);
}

export type IntakeCandidate = Awaited<ReturnType<typeof listIntakeCandidates>>[number];

export async function assetSchedule(asset: Parameters<typeof depreciableOf>[0] & { id: string }) {
  const posted = await db
    .select({ period: assetDepreciationRuns.period, status: assetDepreciationRuns.status })
    .from(assetDepreciationLines)
    .innerJoin(assetDepreciationRuns, eq(assetDepreciationRuns.id, assetDepreciationLines.runId))
    .where(eq(assetDepreciationLines.assetId, asset.id));
  const status = new Map(posted.map((p) => [p.period, p.status]));
  return depreciationSchedule(depreciableOf(asset)).map((row) => ({
    period: row.period,
    amount: row.amount.toString(),
    accumulated: row.accumulated.toString(),
    remaining: row.remaining.toString(),
    run: status.get(row.period) ?? null,
  }));
}

export type ScheduleRow = Awaited<ReturnType<typeof assetSchedule>>[number];

const poster = alias(user, "poster");

export async function listDepreciationRuns() {
  return db
    .select({
      id: assetDepreciationRuns.id,
      period: assetDepreciationRuns.period,
      status: assetDepreciationRuns.status,
      totalAmount: assetDepreciationRuns.totalAmount,
      assetCount: assetDepreciationRuns.assetCount,
      postedAt: assetDepreciationRuns.postedAt,
      postedByName: poster.name,
      updatedAt: assetDepreciationRuns.updatedAt,
    })
    .from(assetDepreciationRuns)
    .leftJoin(poster, eq(poster.id, assetDepreciationRuns.postedById))
    .orderBy(desc(assetDepreciationRuns.period))
    .limit(60);
}

export type DepreciationRunRow = Awaited<ReturnType<typeof listDepreciationRuns>>[number];

export async function depreciationLines(period: string) {
  return db
    .select({
      assetId: assets.id,
      code: assets.code,
      name: assets.name,
      assetClass: assets.assetClass,
      purchaseDate: assets.purchaseDate,
      usefulLifeMonths: assets.usefulLifeMonths,
      cost: assets.cost,
      departmentName: departments.name,
      amount: assetDepreciationLines.amount,
      accumulated: assetDepreciationLines.accumulated,
      remaining: assetDepreciationLines.remaining,
    })
    .from(assetDepreciationLines)
    .innerJoin(assetDepreciationRuns, eq(assetDepreciationRuns.id, assetDepreciationLines.runId))
    .innerJoin(assets, eq(assets.id, assetDepreciationLines.assetId))
    .leftJoin(departments, eq(departments.id, assets.departmentId))
    .where(eq(assetDepreciationRuns.period, period))
    .orderBy(asc(assets.assetClass), asc(assets.code));
}

export type DepreciationLineRow = Awaited<ReturnType<typeof depreciationLines>>[number];

const creator = alias(user, "creator");

export async function listInventories() {
  return db
    .select({
      id: assetInventories.id,
      code: assetInventories.code,
      title: assetInventories.title,
      countDate: assetInventories.countDate,
      status: assetInventories.status,
      envelopeId: assetInventories.envelopeId,
      departmentName: departments.name,
      createdByName: creator.name,
      lineCount: sql<number>`(select count(*)::int from ${assetInventoryLines} where ${assetInventoryLines.inventoryId} = ${assetInventories.id})`,
      issueCount: sql<number>`(select count(*)::int from ${assetInventoryLines} where ${assetInventoryLines.inventoryId} = ${assetInventories.id} and (${assetInventoryLines.result} = 'MISSING' or (${assetInventoryLines.result} = 'DAMAGED') <> (${assetInventoryLines.bookStatus} = 'BROKEN')))`,
    })
    .from(assetInventories)
    .leftJoin(departments, eq(departments.id, assetInventories.departmentId))
    .innerJoin(creator, eq(creator.id, assetInventories.createdById))
    .orderBy(desc(assetInventories.createdAt))
    .limit(100);
}

export type InventoryRow = Awaited<ReturnType<typeof listInventories>>[number];

export async function getInventory(inventoryId: string) {
  const [inventory] = await db
    .select({ inventory: assetInventories, departmentName: departments.name, envelopeStatus: signingEnvelopes.status })
    .from(assetInventories)
    .leftJoin(departments, eq(departments.id, assetInventories.departmentId))
    .leftJoin(signingEnvelopes, eq(signingEnvelopes.id, assetInventories.envelopeId))
    .where(eq(assetInventories.id, inventoryId));
  if (!inventory) return null;
  const [lines, council] = await Promise.all([
    db
      .select({
        assetId: assets.id,
        code: assets.code,
        name: assets.name,
        assetClass: assets.assetClass,
        cost: assets.cost,
        holderName: holder.name,
        bookStatus: assetInventoryLines.bookStatus,
        bookValue: assetInventoryLines.bookValue,
        result: assetInventoryLines.result,
        condition: assetInventoryLines.condition,
        note: assetInventoryLines.note,
      })
      .from(assetInventoryLines)
      .innerJoin(assets, eq(assets.id, assetInventoryLines.assetId))
      .leftJoin(holder, eq(holder.id, assetInventoryLines.bookHolderId))
      .where(eq(assetInventoryLines.inventoryId, inventoryId))
      .orderBy(asc(assets.code)),
    db.select({ id: user.id, name: user.name }).from(user).where(inArray(user.id, inventory.inventory.councilIds)),
  ]);
  return {
    ...inventory,
    lines,
    council: inventory.inventory.councilIds.map((id) => council.find((c) => c.id === id)?.name ?? id),
  };
}

export type InventoryDetail = NonNullable<Awaited<ReturnType<typeof getInventory>>>;

export async function listDisposals() {
  return db
    .select({
      id: assetDisposals.id,
      code: assetDisposals.code,
      status: assetDisposals.status,
      assetId: assets.id,
      assetCode: assets.code,
      assetName: assets.name,
      assetClass: assets.assetClass,
      cost: assets.cost,
      reason: assetDisposals.reason,
      method: assetDisposals.method,
      proposedResidual: assetDisposals.proposedResidual,
      residualValue: assetDisposals.residualValue,
      proceeds: assetDisposals.proceeds,
      disposalCost: assetDisposals.disposalCost,
      decisionNumber: assetDisposals.decisionNumber,
      decisionDate: assetDisposals.decisionDate,
      decisionDocumentId: assetDisposals.decisionDocumentId,
      decisionStatus: outgoingDocuments.status,
      envelopeId: assetDisposals.envelopeId,
      createdById: assetDisposals.createdById,
      createdByName: creator.name,
      createdAt: assetDisposals.createdAt,
    })
    .from(assetDisposals)
    .innerJoin(assets, eq(assets.id, assetDisposals.assetId))
    .innerJoin(creator, eq(creator.id, assetDisposals.createdById))
    .leftJoin(outgoingDocuments, eq(outgoingDocuments.id, assetDisposals.decisionDocumentId))
    .orderBy(desc(assetDisposals.createdAt))
    .limit(200);
}

export type DisposalRow = Awaited<ReturnType<typeof listDisposals>>[number];
