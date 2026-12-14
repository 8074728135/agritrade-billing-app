import { redirect } from "next/navigation";
import { requireCustomerSession } from "@/lib/auth";
import { CustomerPortalClient } from "@/components/CustomerPortalClient";

export const dynamic = "force-dynamic";

export default async function CustomerPortalPage() {
  const customer = await requireCustomerSession();
  if (!customer) {
    redirect("/login?portal=customer");
  }
  return <CustomerPortalClient customer={customer} />;
}
