import { redirect } from "next/navigation";
import { requireSellerSession } from "@/lib/auth";
import { CatalogueClient } from "@/components/CatalogueClient";

export const dynamic = "force-dynamic";

export default async function CataloguePage() {
  const seller = await requireSellerSession();
  if (!seller) {
    redirect("/login");
  }
  return <CatalogueClient seller={seller} />;
}
