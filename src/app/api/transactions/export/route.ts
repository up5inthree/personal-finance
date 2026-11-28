import { api, requireHousehold } from "@/lib/server";
import { getFinance } from "@/lib/data";
import { transactionsCsv } from "@/lib/transaction-export";
export const GET = api(async () => {
  await requireHousehold();
  const data = await getFinance();
  return new Response(transactionsCsv(data.rows, data.accounts), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="household-transactions-${data.today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
