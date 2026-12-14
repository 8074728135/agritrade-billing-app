import { redirect } from "next/navigation";
import { requireCustomerSession, requireSellerSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const seller = await requireSellerSession();
  if (seller) {
    redirect(seller.onboardingCompleted ? "/billing" : "/onboarding");
  }
  const customer = await requireCustomerSession();
  if (customer) {
    redirect("/portal");
  }
  redirect("/login");
}
