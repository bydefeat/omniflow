import type { Metadata } from "next";

import { AssetsView } from "@/modules/assets/components/assets-view";
import {
  canPostDepreciation,
  depreciationLines,
  headedDepartmentIds,
  isAssetManager,
  isDirector,
  listAssets,
  listDepreciationRuns,
  listDisposals,
  listHandovers,
  listIntakeCandidates,
  listInventories,
} from "@/modules/assets/assets.query";
import { isPeriod } from "@/modules/assets/assets.service";
import { listDocumentPeople } from "@/modules/documents/documents.query";
import { vietnamToday } from "@/modules/documents/documents.service";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tài sản" };

const TABS = ["mine", "all", "handovers", "intake", "depreciation", "inventories", "disposals"];

export default async function AssetsPage({ searchParams }: PageProps<"/workspace/assets">) {
  const { user } = await requireSession();
  const params = await searchParams;
  const requested = params.tab;
  const today = vietnamToday();
  const period = typeof params.period === "string" && isPeriod(params.period) ? params.period : today.slice(0, 7);
  const manager = isAssetManager(user.role);
  const director = isDirector(user.role);
  const headed = await headedDepartmentIds(user.id);
  const scopeLabel = manager ? "Toàn bộ tài sản" : headed.length ? "Tài sản của đơn vị" : null;
  const [mine, all, handovers, intake, directory, runs, lines, inventories, disposals] = await Promise.all([
    listAssets(user, "mine"),
    scopeLabel ? listAssets(user, "all") : [],
    listHandovers(user),
    manager ? listIntakeCandidates() : [],
    manager ? listDocumentPeople() : null,
    manager ? listDepreciationRuns() : [],
    manager ? depreciationLines(period) : [],
    manager ? listInventories() : [],
    manager || director ? listDisposals() : [],
  ]);
  const tab = typeof requested === "string" && TABS.includes(requested) ? requested : "mine";
  return (
    <AssetsView
      tab={tab}
      viewerId={user.id}
      manager={manager}
      scopeLabel={scopeLabel}
      mine={mine}
      all={all}
      handovers={handovers}
      intake={intake}
      people={directory?.people ?? []}
      director={director}
      today={today}
      departments={directory?.departments ?? []}
      depreciation={manager ? { period, runs, lines, canPost: canPostDepreciation(user.role) } : null}
      inventories={inventories}
      disposals={disposals}
    />
  );
}
