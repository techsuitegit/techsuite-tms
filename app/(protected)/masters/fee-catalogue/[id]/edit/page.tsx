import { FeeCatalogueFormPage } from "@/app/ui/modules/masters/fee-catalogue-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <FeeCatalogueFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
