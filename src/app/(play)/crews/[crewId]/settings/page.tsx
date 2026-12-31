import { CrewSettings } from "@/components/play/CrewSettings";

export default async function CrewSettingsPage({ params }: { params: Promise<{ crewId: string }> }) {
  const { crewId } = await params;
  return <CrewSettings key={crewId} crewId={crewId} />;
}
