import { TelemetryFormPage } from "@/app/ui/modules/masters/telemetry-form-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <TelemetryFormPage mode="edit" recordId={decodeURIComponent(id)} />;
}
