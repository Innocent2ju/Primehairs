export function Assurance() {
  const credentials = [
    "CAC Verified",
    "Raw Single-Donor Hair",
    "Verified Dispatch",
    "Secure Checkout",
  ];

  return (
      <div className="w-full px-4 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-12 md:items-center md:gap-10">
          <div className="space-y-3 md:col-span-5">
            <h2
              id="peace-of-mind"
              className="text-3xl font-semibold leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl"
            >
              You&apos;re also buying peace of mind.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400 sm:text-base">
              Checked before it leaves, packed properly, and delivered straight
              to you without guesswork.
            </p>
          </div>

          <div className="md:col-span-7">
            <div className="aspect-[4/3] w-full overflow-hidden bg-neutral-100 dark:bg-neutral-900 sm:aspect-[16/10]">
              <img
                src="/og-default.png"
                alt="PrimeHairs quality check and packaging"
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        <div>
          <ul className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2.5 text-xs font-medium tracking-wide text-neutral-700 dark:text-neutral-300 sm:text-sm">
            {credentials.map((item) => (
              <li key={item} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-current opacity-60"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
  );
}