import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { CompareClient } from "@/components/CompareClient";

export const dynamic = "force-dynamic";

export default async function ComparePage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <CompareClient seller={seller} />;
}
