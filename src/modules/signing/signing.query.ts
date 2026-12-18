import { and, asc, desc, eq, exists, isNull, or } from "drizzle-orm";

import { signerProfiles } from "@/modules/signatures/signatures.schema";
import { user } from "@/modules/users/users.schema";
import { db } from "@/shared/libs/db.lib";
import { hasRole } from "@/shared/libs/role.lib";

import { signingEnvelopeEvents, signingEnvelopes, signingEnvelopeSigners, signingEnvelopeVersions } from "./signing.schema";

const isParticipant = (userId: string) =>
  or(
    eq(signingEnvelopes.createdById, userId),
    exists(
      db
        .select({ one: signingEnvelopeSigners.id })
        .from(signingEnvelopeSigners)
        .where(and(eq(signingEnvelopeSigners.envelopeId, signingEnvelopes.id), eq(signingEnvelopeSigners.userId, userId))),
    ),
  );

export async function listEnvelopes(userId: string) {
  const rows = await db
    .select({
      id: signingEnvelopes.id,
      title: signingEnvelopes.title,
      status: signingEnvelopes.status,
      createdById: signingEnvelopes.createdById,
      createdByName: user.name,
      currentVersion: signingEnvelopes.currentVersion,
      createdAt: signingEnvelopes.createdAt,
      completedAt: signingEnvelopes.completedAt,
      waitingForMe: exists(
        db
          .select({ one: signingEnvelopeSigners.id })
          .from(signingEnvelopeSigners)
          .where(
            and(
              eq(signingEnvelopeSigners.envelopeId, signingEnvelopes.id),
              eq(signingEnvelopeSigners.userId, userId),
              eq(signingEnvelopeSigners.status, "PENDING"),
            ),
          ),
      ).mapWith(Boolean),
    })
    .from(signingEnvelopes)
    .innerJoin(user, eq(user.id, signingEnvelopes.createdById))
    .where(isParticipant(userId))
    .orderBy(desc(signingEnvelopes.createdAt))
    .limit(200);
  return rows;
}

export type EnvelopeListRow = Awaited<ReturnType<typeof listEnvelopes>>[number];

export async function canAccessEnvelope(envelopeId: string, viewer: { id: string; role?: string | null }) {
  if (hasRole(viewer.role, "admin")) return true;
  const [row] = await db
    .select({ id: signingEnvelopes.id })
    .from(signingEnvelopes)
    .where(and(eq(signingEnvelopes.id, envelopeId), isParticipant(viewer.id)));
  return Boolean(row);
}

export async function getEnvelopeDetail(envelopeId: string) {
  const [envelope] = await db
    .select({
      id: signingEnvelopes.id,
      title: signingEnvelopes.title,
      note: signingEnvelopes.note,
      status: signingEnvelopes.status,
      createdById: signingEnvelopes.createdById,
      createdByName: user.name,
      currentVersion: signingEnvelopes.currentVersion,
      sealRequired: signingEnvelopes.sealRequired,
      completedAt: signingEnvelopes.completedAt,
      hasAuditReport: signingEnvelopes.auditStorageKey,
      createdAt: signingEnvelopes.createdAt,
    })
    .from(signingEnvelopes)
    .innerJoin(user, eq(user.id, signingEnvelopes.createdById))
    .where(eq(signingEnvelopes.id, envelopeId));
  if (!envelope) return null;
  const [signers, versions, events] = await Promise.all([
    db
      .select({
        id: signingEnvelopeSigners.id,
        userId: signingEnvelopeSigners.userId,
        name: user.name,
        email: user.email,
        stepOrder: signingEnvelopeSigners.stepOrder,
        kind: signingEnvelopeSigners.kind,
        mode: signingEnvelopeSigners.mode,
        title: signingEnvelopeSigners.title,
        status: signingEnvelopeSigners.status,
        actedAt: signingEnvelopeSigners.actedAt,
      })
      .from(signingEnvelopeSigners)
      .innerJoin(user, eq(user.id, signingEnvelopeSigners.userId))
      .where(eq(signingEnvelopeSigners.envelopeId, envelopeId))
      .orderBy(asc(signingEnvelopeSigners.stepOrder), asc(signingEnvelopeSigners.createdAt)),
    db
      .select({
        version: signingEnvelopeVersions.version,
        sha256: signingEnvelopeVersions.sha256,
        sizeBytes: signingEnvelopeVersions.sizeBytes,
        sourceFileName: signingEnvelopeVersions.sourceFileName,
        sourceSha256: signingEnvelopeVersions.sourceSha256,
        createdByName: user.name,
        createdAt: signingEnvelopeVersions.createdAt,
      })
      .from(signingEnvelopeVersions)
      .innerJoin(user, eq(user.id, signingEnvelopeVersions.createdById))
      .where(eq(signingEnvelopeVersions.envelopeId, envelopeId))
      .orderBy(asc(signingEnvelopeVersions.version)),
    db
      .select({
        id: signingEnvelopeEvents.id,
        action: signingEnvelopeEvents.action,
        actorName: user.name,
        note: signingEnvelopeEvents.note,
        version: signingEnvelopeEvents.version,
        createdAt: signingEnvelopeEvents.createdAt,
      })
      .from(signingEnvelopeEvents)
      .innerJoin(user, eq(user.id, signingEnvelopeEvents.actorId))
      .where(eq(signingEnvelopeEvents.envelopeId, envelopeId))
      .orderBy(asc(signingEnvelopeEvents.createdAt)),
  ]);
  return { ...envelope, hasAuditReport: Boolean(envelope.hasAuditReport), signers, versions, events };
}

export type EnvelopeDetail = NonNullable<Awaited<ReturnType<typeof getEnvelopeDetail>>>;

export async function getEnvelopeFile(envelopeId: string, kind: "version" | "source" | "audit", version?: number) {
  if (kind === "audit") {
    const [row] = await db
      .select({ key: signingEnvelopes.auditStorageKey, title: signingEnvelopes.title })
      .from(signingEnvelopes)
      .where(eq(signingEnvelopes.id, envelopeId));
    return row?.key ? { key: row.key, fileName: `chung-nhan-hoan-tat-${envelopeId}.pdf`, mimeType: "application/pdf" } : null;
  }
  const [row] = await db
    .select({
      storageKey: signingEnvelopeVersions.storageKey,
      sourceStorageKey: signingEnvelopeVersions.sourceStorageKey,
      sourceFileName: signingEnvelopeVersions.sourceFileName,
      version: signingEnvelopeVersions.version,
      current: signingEnvelopes.currentVersion,
    })
    .from(signingEnvelopeVersions)
    .innerJoin(signingEnvelopes, eq(signingEnvelopes.id, signingEnvelopeVersions.envelopeId))
    .where(
      and(
        eq(signingEnvelopeVersions.envelopeId, envelopeId),
        eq(signingEnvelopeVersions.version, version ?? signingEnvelopes.currentVersion),
      ),
    );
  if (!row) return null;
  if (kind === "source") {
    return row.sourceStorageKey
      ? { key: row.sourceStorageKey, fileName: row.sourceFileName ?? "tep-goc", mimeType: "application/octet-stream" }
      : null;
  }
  return { key: row.storageKey, fileName: `${envelopeId}-v${row.version}.pdf`, mimeType: "application/pdf" };
}

export async function listSignerOptions() {
  return db
    .select({ id: user.id, name: user.name, email: user.email, title: signerProfiles.title })
    .from(user)
    .leftJoin(signerProfiles, eq(signerProfiles.userId, user.id))
    .where(or(isNull(user.banned), eq(user.banned, false)))
    .orderBy(asc(user.name));
}

export type SignerOption = Awaited<ReturnType<typeof listSignerOptions>>[number];
