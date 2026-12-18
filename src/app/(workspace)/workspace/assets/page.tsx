import type { Metadata } from "next";

import { AssetsView } from "@/modules/assets/components/assets-view";
import {
  headedDepartmentIds,
  isAssetManager,
  listAssets,
  listHandovers,
  listIntakeCandidates,
} from "@/modules/assets/assets.query";
import { listDocumentPeople } from "@/modules/documents/documents.query";
import { requireSession } from "@/shared/libs/session.lib";

export const metadata: Metadata = { title: "Tài sản" };

const TABS = ["mine", "all", "handovers", "intake"];

export default async function AssetsPage({ searchParams }: PageProps<"/workspace/assets">) {
  const { user } = await requireSession();
  const requested = (await searchParams).tab;
  const manager = isAssetManager(user.role);
  const headed = await headedDepartmentIds(user.id);
  const scopeLabel = manager ? "Toàn bộ tài sản" : headed.length ? "Tài sản của đơn vị" : null;
  const [mine, all, handovers, intake, people] = await Promise.all([
    listAssets(user, "mine"),
    scopeLabel ? listAssets(user, "all") : [],
    listHandovers(user),
    manager ? listIntakeCandidates() : [],
    manager ? listDocumentPeople().then((r) => r.people) : [],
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
      people={people}
    />
  );
}
