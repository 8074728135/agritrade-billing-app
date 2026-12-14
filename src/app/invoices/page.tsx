import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { InvoicesClient } from "@/components/InvoicesClient";

export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <InvoicesClient seller={seller} />;
}
