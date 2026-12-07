import { PtlThresholdFormPage } from "@/app/ui/modules/masters/ptl-threshold-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PtlThresholdFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
