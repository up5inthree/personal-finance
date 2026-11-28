import { Shell } from "@/components/shell";
import { getFinance } from "@/lib/data";
export const dynamic = "force-dynamic";
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const data = await getFinance();
  return (
    <Shell
      name={data.user.name}
      household={data.household.name}
      sample={data.isSample}
    >
      {children}
    </Shell>
  );
}
