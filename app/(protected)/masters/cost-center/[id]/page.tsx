import { CostCenterFormPage } from "@/app/ui/modules/masters/cost-center-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CostCenterFormPage mode="view" recordId={decodeURIComponent(id)} />;
}
