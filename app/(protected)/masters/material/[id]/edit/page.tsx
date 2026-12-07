import { MaterialFormPage } from "@/app/ui/modules/masters/material-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MaterialFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
