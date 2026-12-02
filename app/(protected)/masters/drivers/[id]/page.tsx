import { DriverFormPage } from "@/app/ui/modules/masters/driver-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DriverFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
