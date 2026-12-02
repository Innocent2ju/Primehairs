const MARQUEE_ITEMS = [
  "100% Raw Human Hair",
  "Nationwide Delivery",
  "Single-Donor Bundles",
  "HD Lace Frontals",
  "Tangle-Free Guarantee",
  "Fast Dispatch",
];

export function InfiniteMarquee() {
  return (
    <div>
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
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r from-white to-transparent dark:from-black sm:w-20" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-white to-transparent dark:from-black sm:w-20" />

      <div className="animate-marquee-track">
        {[0, 1].map((copyIndex) => (
          <div
            key={copyIndex}
            aria-hidden={copyIndex === 1}
            className="flex shrink-0 items-center gap-8 pr-8 sm:gap-12 sm:pr-12"
          >
            {MARQUEE_ITEMS.map((text, itemIndex) => (
              <div
                key={`${copyIndex}-${itemIndex}`}
                className="flex shrink-0 items-center gap-8 sm:gap-12"
              >
                <span className="text-xs font-medium uppercase tracking-widest text-neutral-700 dark:text-neutral-300 sm:text-sm">
                  {text}
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-neutral-400 dark:bg-neutral-600" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}