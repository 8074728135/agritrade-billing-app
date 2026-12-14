import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { ReportsClient } from "@/components/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <ReportsClient seller={seller} />;
}
