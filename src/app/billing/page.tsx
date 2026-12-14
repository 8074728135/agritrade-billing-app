import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { BillingClient } from "@/components/BillingClient";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <BillingClient seller={seller} />;
}
