import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

type SessionData = { userId: string };

const COOKIE_NAME = "bookworm_session";

/** For signed-in screens: sends anyone without a session to the welcome screen. */
export async function requireUserId(): Promise<string> {
  const { userId } = await getSession();
  if (!userId) redirect("/");
  return userId;
}

export async function getSession() {
  // Read first: it tells the build that this page needs a real request.
  const cookieStore = await cookies();
  const password = process.env.SESSION_SECRET;
  if (!password) throw new Error("SESSION_SECRET is not set");

  return getIronSession<SessionData>(cookieStore, {
    cookieName: COOKIE_NAME,
    password,
    cookieOptions: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    },
  });
}
