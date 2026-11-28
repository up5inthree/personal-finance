import { commitCsv, csvCommitSchema } from "@/lib/csv-server";
import { api, jsonBody, limited, requireHousehold } from "@/lib/server";

export const POST = api(async (request) => {
  const { household, user } = await requireHousehold();
  await limited(`csv-commit:${household.id}`, 30);
  const input = csvCommitSchema.parse(await jsonBody(request, 4 * 1024 * 1024));
  return commitCsv(input, household.id, household.timezone, user.id);
});
