import {
  Headset,
  Truck,
  Sparkles,
  Crown,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from "lucide-react";

const MARQUEE_ITEMS: { label: string; icon?: LucideIcon }[] = [
  { label: "Strong Support", icon: Headset },
  { label: "Nationwide Delivery", icon: Truck },
  { label: "Single-Donor Bundles", icon: Sparkles },
  { label: "HD Lace Frontals", icon: Crown },
  { label: "Tangle-Free Guarantee", icon: ShieldCheck },
  { label: "Fast Dispatch", icon: Zap },
];

export function InfiniteMarquee() {
  return (
    <div className="relative overflow-hidden">
      <style>{`
        @keyframes marquee-scroll {
          0% {
            transform: translateX(0%);
          }
          100% {
            transform: translateX(-50%);
          }
        }
        .animate-marquee-track {
          display: flex;
          width: max-content;
          animation: marquee-scroll 25s linear infinite;
        }
        .animate-marquee-track:hover {
          animation-play-state: paused;
        }
      `}</style>

      {/* Edge fade masks */}
      <div className="absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-dark to-transparent dark:from-black sm:w-20" />
      <div className="absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-dark to-transparent dark:from-black sm:w-20" />

      <div className="animate-marquee-track">
        {[0, 1].map((copyIndex) => (
          <div
            key={copyIndex}
            aria-hidden={copyIndex === 1}
            className="flex shrink-0 items-center gap-8 pr-8 sm:gap-12 sm:pr-12"
          >
            {MARQUEE_ITEMS.map(({ label, icon: Icon }, itemIndex) => (
              <div
                key={`${copyIndex}-${itemIndex}`}
                className="flex shrink-0 items-center gap-8 sm:gap-12"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium uppercase text-neutral-700 dark:text-neutral-300 sm:text-sm">
                  {Icon && <Icon className="h-5 w-5 shrink-0" />}
                  {label}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}