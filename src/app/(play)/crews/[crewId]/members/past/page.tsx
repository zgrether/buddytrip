import { PastMembers } from "@/components/play/PastMembers";

export default async function PastMembersPage({ params }: { params: Promise<{ crewId: string }> }) {
  const { crewId } = await params;
  return <PastMembers key={crewId} crewId={crewId} />;
}
