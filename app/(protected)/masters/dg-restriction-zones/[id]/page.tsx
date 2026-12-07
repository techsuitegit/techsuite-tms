import { DgRestrictionZoneFormPage } from "@/app/ui/modules/masters/dg-restriction-zone-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DgRestrictionZoneFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
