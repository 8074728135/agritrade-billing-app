import { redirect } from "next/navigation";
import { requireCustomerSession, requireSellerSession } from "@/lib/auth";
import { LoginClient } from "@/components/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ portal?: string }>;
}) {
  const params = await searchParams;
  const requestedPortal = params.portal === "customer" ? "customer" : params.portal === "owner" ? "owner" : null;

  if (requestedPortal === "customer") {
    const customer = await requireCustomerSession();
    if (customer) {
      redirect("/portal");
    }
    return <LoginClient initialPortal="customer" />;
  }

  if (requestedPortal === "owner") {
    const seller = await requireSellerSession();
    if (seller) {
      redirect(seller.onboardingCompleted ? "/billing" : "/onboarding");
    }
    return <LoginClient initialPortal="owner" />;
  }

  // Default /login without ?portal=...: redirect only if no switch requested, or show chooser
  const seller = await requireSellerSession();
  if (seller) {
    redirect(seller.onboardingCompleted ? "/billing" : "/onboarding");
  }
  const customer = await requireCustomerSession();
  if (customer) {
    redirect("/portal");
  }
  return <LoginClient initialPortal="owner" />;
}
