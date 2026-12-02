import { ShippingPointFormPage } from "@/app/ui/modules/masters/shipping-point-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ShippingPointFormPage mode="view" recordId={decodeURIComponent(id)} />;
}
