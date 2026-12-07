import { HaulierFormPage } from "@/app/ui/modules/masters/haulier-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <HaulierFormPage mode="view" recordId={decodeURIComponent(id)} />;
}
