import { CrewMembers } from "@/components/play/CrewMembers";

export default async function CrewMembersPage({ params }: { params: Promise<{ crewId: string }> }) {
  const { crewId } = await params;
  return <CrewMembers key={crewId} crewId={crewId} />;
}
