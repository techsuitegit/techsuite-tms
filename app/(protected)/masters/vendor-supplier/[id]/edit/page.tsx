import { VendorFormPage } from "@/app/ui/modules/masters/vendor-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <VendorFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
