import { CylinderFormPage } from "@/app/ui/modules/masters/cylinder-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <CylinderFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
