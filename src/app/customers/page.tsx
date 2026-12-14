import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { CustomersClient } from "@/components/CustomersClient";

export const dynamic = "force-dynamic";

export default async function CustomersPage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <CustomersClient seller={seller} />;
}
