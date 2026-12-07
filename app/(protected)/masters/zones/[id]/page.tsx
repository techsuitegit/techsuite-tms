import { ZoneFormPage } from "@/app/ui/modules/masters/zone-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ZoneFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
