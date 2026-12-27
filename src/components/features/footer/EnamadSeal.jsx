"use client";

import { useState } from "react";

const sealQuery = "id=9121705&Code=3QpV3mTKcpgndtSpIuHO8XRpxOebq9xM";

export default function EnamadSeal() {
  const [loaded, setLoaded] = useState(false);

  return (
    <a
      href={`https://trustseal.enamad.ir/?${sealQuery}`}
      target="_blank"
      rel="noopener"
      referrerPolicy="origin"
      aria-label="استعلام نماد اعتماد الکترونیکی تنادور"
      className="relative block h-32 w-28 overflow-hidden rounded-lg bg-white"
    >
      {!loaded && (
        <span className="flex h-full flex-col items-center justify-center gap-2 text-sm font-medium text-gray-700 underline underline-offset-4">
          {/* Only the live seal can show the current star rating. */}
          <span
            aria-hidden="true"
            className="h-[72px] w-[96px] bg-top bg-no-repeat"
            style={{ backgroundImage: "url('/logo/enamad.png')", backgroundSize: "100% auto" }}
          />
          استعلام اینماد
        </span>
      )}
      {/* Keep lazy: eNamad can take a minute to answer, and an eager image holds the tab spinner that long. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        loading="lazy"
        src={`https://trustseal.enamad.ir/logo.aspx?${sealQuery}`}
        data-skip-site-fallback=""
        referrerPolicy="origin"
        code="3QpV3mTKcpgndtSpIuHO8XRpxOebq9xM"
        alt="نماد اعتماد الکترونیکی تنادور"
        width="125"
        height="136"
        decoding="async"
        fetchPriority="low"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(false)}
        className={`absolute inset-0 h-full w-full object-contain p-2 ${loaded ? "opacity-100" : "opacity-0"}`}
      />
    </a>
  );
}
