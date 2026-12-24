import { MenuPage } from "@/components/menu";

export default async function RestaurantPage({ params }: { params: Promise<{ id: string }> }) {
  return <MenuPage id={(await params).id} />;
}
