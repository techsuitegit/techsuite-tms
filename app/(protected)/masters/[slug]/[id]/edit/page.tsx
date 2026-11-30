import { notFound } from "next/navigation";

import { IN_SCOPE_SLUGS } from "@/app/config/menu-permissions";
import { extraMasterBySlug } from "@/app/ui/modules/masters/extra-masters";
import { ExtraMasterFormPage } from "@/app/ui/modules/masters/extra-master-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ slug: string; id: string }>;
}) {
  const { slug, id } = await params;
  if (!IN_SCOPE_SLUGS.includes(slug) || !extraMasterBySlug(slug)) notFound();
  return <ExtraMasterFormPage slug={slug} mode="edit" recordId={decodeURIComponent(id)} />;
}
