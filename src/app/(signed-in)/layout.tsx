import type { ReactNode } from "react";
import Tabs from "./tabs";

// The frame only. Each page checks sign-in itself, because a layout is not re-run on navigation.
export default function SignedInLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <>
      <Tabs />
      <main className="screen">{children}</main>
    </>
  );
}
