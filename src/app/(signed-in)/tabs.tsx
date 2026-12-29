"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/art";
import Orb from "@/components/orb";

export default function Tabs() {
  const path = usePathname();
  const current = (href: string) => (path === href ? "page" : undefined);

  return (
    <nav className="tabs" aria-label="Main">
      <Link href="/call" aria-current={current("/call")}>
        <Orb variant="tiny" />
        Bookworm
      </Link>
      <Link href="/library" aria-current={current("/library")}>
        <Icon name="book" />
        My books
      </Link>
    </nav>
  );
}
