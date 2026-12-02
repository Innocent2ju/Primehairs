import Link from "next/link";

const CREDENTIALS = [
  "CAC Verified",
  "Raw Single-Donor Hair",
  "Verified Dispatch",
  "Secure Checkout",
];

const FOOTER_LINKS = [
  { label: "Shop All", href: "/products" },
  { label: "Popular", href: "/categories/popular" },
  { label: "Lifestyle", href: "/categories/lifestyle" },
  { label: "Luxurious", href: "/categories/luxurious" },
];

export function Footer() {
  return (
    <footer className="w-full border-t border-neutral-200 dark:border-neutral-800">

        {/* Main footer row */}
        <div className="flex flex-col gap-6 py-8 sm:flex-row sm:items-center sm:justify-between sm:py-10">
          <div className="space-y-1">
            <Link
              href="/"
              className="text-base font-semibold tracking-tight sm:text-lg"
            >
              PrimeHairs
            </Link>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Raw human hair wigs, bundles &amp; extensions delivered across
              Nigeria.
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-neutral-600 dark:text-neutral-400 sm:text-sm"
          >
            {FOOTER_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="transition hover:text-neutral-950 dark:hover:text-white"
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Copyright */}
        <div className="border-t border-neutral-200 py-4 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          &copy; {new Date().getFullYear()} PrimeHairs. All rights reserved.
        </div>
    </footer>
  );
}