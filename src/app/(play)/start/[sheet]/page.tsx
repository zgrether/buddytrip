import { WhoScreen } from "@/components/play/WhoScreen";

export default async function WhoPage({ params }: { params: Promise<{ sheet: string }> }) {
  return <WhoScreen sheetId={(await params).sheet} />;
}
