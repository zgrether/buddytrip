import { WelcomeScreen } from "@/components/signed-out/WelcomeScreen";
import { safeNextPath } from "@/lib/nextPath";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return <WelcomeScreen next={typeof next === "string" ? safeNextPath(next) : null} />;
}
