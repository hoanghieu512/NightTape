import { summaryHandler } from "../../../../server/api.ts";
import { getRuntime } from "../../../../server/runtime.ts";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  return summaryHandler(request, getRuntime());
}
