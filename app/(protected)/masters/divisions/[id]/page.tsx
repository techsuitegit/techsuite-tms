import { DivisionFormPage } from "@/app/ui/modules/masters/division-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <DivisionFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
