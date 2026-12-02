import { TruckFormPage } from "@/app/ui/modules/masters/truck-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TruckFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
