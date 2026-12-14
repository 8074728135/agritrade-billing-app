import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { StockClient } from "@/components/StockClient";

export const dynamic = "force-dynamic";

export default async function StockPage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <StockClient seller={seller} />;
}
