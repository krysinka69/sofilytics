import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { onlineStatus, uploadOnline } from "@/lib/server/online";

export const GET = handler(({ user }) => ({ online: user.isOwner ? onlineStatus() : null }));
export const POST = handler(({ user }) => {
  if (!user.isOwner || !onlineStatus()) throw new UserError("The online copy isn't set up.", 409);
  uploadOnline();
  return { online: onlineStatus() };
});
