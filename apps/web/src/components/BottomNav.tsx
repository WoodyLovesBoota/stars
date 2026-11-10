"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Grid, Package, Search, Trend } from "./Icons";
import styles from "./BottomNav.module.scss";

const ITEMS = [
  { href: "/", label: "트렌드", Icon: Trend, match: (p: string) => p === "/" || p.startsWith("/repo/") },
  { href: "/skills", label: "스킬", Icon: Package, match: (p: string) => p.startsWith("/skills") },
  { href: "/categories", label: "카테고리", Icon: Grid, match: (p: string) => p.startsWith("/categories") },
  { href: "/search", label: "검색", Icon: Search, match: (p: string) => p.startsWith("/search") },
];

export function BottomNav() {
  const pathname = usePathname() ?? "/";
  return (
    <nav aria-label="주요 메뉴" className={styles.nav}>
      {ITEMS.map(({ href, label, Icon, match }) => {
        const active = match(pathname);
        return (
          <Link key={href} href={href} className={styles.item} data-active={active} aria-current={active && pathname === href ? "page" : undefined}>
            <Icon size={22} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
