import { StockReservationViewPage } from "@/app/ui/modules/tms/stock-reservation/stock-reservation-view-page";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <StockReservationViewPage recordId={decodeURIComponent(id)} />;
}
