import { handler } from "@/lib/server/api";
import { loadDemo, removeDemo } from "@/lib/server/demo";
export const POST = handler(({ user }) => loadDemo(user.id));
export const DELETE = handler(({ user }) => removeDemo(user.id));
