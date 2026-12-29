import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { checkOrigin, failure } from "@/lib/server/api";
import { signIn, signOut, signUp } from "@/lib/server/auth";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("signout") }),
  z.object({ action: z.literal("signin"), email: z.email("Enter a valid email"), password: z.string().min(1, "Enter your password").max(200) }),
  z.object({ action: z.literal("signup"), email: z.email("Enter a valid email"), password: z.string().min(8, "Use at least 8 characters").max(200) }),
]);
export async function POST(req: NextRequest) {
  try {
    checkOrigin(req);
    const body = schema.parse(await req.json());
    if (body.action === "signout") await signOut();
    else if (body.action === "signin") await signIn(body.email, body.password);
    else await signUp(body.email, body.password);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return failure(e);
  }
}
