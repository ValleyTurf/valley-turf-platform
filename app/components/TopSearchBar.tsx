"use client";

// Sticky customer search at the top of every CRM page. Hidden on the
// Customers list, which has its own search box (look-and-feel pass,
// 2026-12-21). A client component so it follows in-app navigation; the
// layout around it doesn't re-render between pages.
import { usePathname } from "next/navigation";
import CustomerTypeahead from "@/app/components/CustomerTypeahead";
import { SearchIcon } from "@/app/components/icons";

export default function TopSearchBar() {
  const pathname = usePathname();
  if (pathname === "/customers") return null;

  return (
    <div className="sticky top-0 z-30 border-b border-[#e7e2d5] bg-white/95 px-4 py-3 backdrop-blur sm:px-6">
      <div className="relative max-w-sm">
        <SearchIcon
          size={16}
          className="pointer-events-none absolute left-3 top-[11px] z-10 text-[#8b8d82]"
        />
        <CustomerTypeahead
          placeholder="Search name, phone or address..."
          navigateOnSelect
          inputClassName="w-full rounded-xl border border-[#d9d4c6] bg-white py-2 pl-9 pr-4 text-sm text-[#174734] outline-none transition placeholder:text-[#8b8d82] focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20"
        />
      </div>
    </div>
  );
}
