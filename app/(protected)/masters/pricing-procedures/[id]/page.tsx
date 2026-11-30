import { PricingProcedureFormPage } from "@/app/ui/modules/masters/pricing-procedure-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PricingProcedureFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
