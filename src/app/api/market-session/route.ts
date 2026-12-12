import { marketSessionHandler } from "../../../server/api.ts";
import { getRuntime } from "../../../server/runtime.ts";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return marketSessionHandler(getRuntime());
}
