import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { OnboardingClient } from "@/components/OnboardingClient";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <OnboardingClient seller={seller} />;
}
