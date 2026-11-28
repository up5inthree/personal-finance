import { db } from "@/db";
import { csvInputSchema } from "@/lib/csv";
import { getCsvPreview } from "@/lib/csv-server";
import { api, jsonBody, limited, requireHousehold } from "@/lib/server";

export const POST = api(async (request) => {
  const { household } = await requireHousehold();
  await limited(`csv-preview:${household.id}`, 60);
  const input = csvInputSchema.parse(await jsonBody(request, 4 * 1024 * 1024));
  return getCsvPreview(db, input, household.id, household.timezone);
});
