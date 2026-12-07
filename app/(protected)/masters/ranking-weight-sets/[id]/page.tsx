import { RankingWeightSetDetailPage } from "@/app/ui/modules/masters/ranking-weight-set-detail-page";

type PageProps = {
  params: Promise<{ id: string }>;
};

export default async function Page({ params }: PageProps) {
  const { id } = await params;
  return <RankingWeightSetDetailPage id={id} />;
}
