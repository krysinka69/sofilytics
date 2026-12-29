import { handler } from "@/lib/server/api";
import { overview } from "@/lib/server/analytics";
import { filterFromParams } from "@/lib/filters";
export const GET = handler(({ user, query }) => overview(user, filterFromParams(query)));
