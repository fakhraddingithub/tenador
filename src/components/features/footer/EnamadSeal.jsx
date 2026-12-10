"use client";

import { useEffect, useRef, useState } from "react";

const sealQuery = "id=9121705&Code=3QpV3mTKcpgndtSpIuHO8XRpxOebq9xM";

export default function EnamadSeal() {
  const link = useRef(null);
  const [nearFooter, setNearFooter] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setNearFooter(true);
        observer.disconnect();
      }
    }, { rootMargin: "200px" });
    observer.observe(link.current);
    return () => observer.disconnect();
  }, []);

  return (
    <a
      ref={link}
      href={`https://trustseal.enamad.ir/?${sealQuery}`}
      target="_blank"
      rel="noopener"
      referrerPolicy="origin"
      aria-label="استعلام نماد اعتماد الکترونیکی تنادور"
      className="relative flex h-32 w-28 flex-col items-center justify-center gap-1 overflow-hidden rounded-lg bg-white p-2 text-slate-800"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo/enamad.svg" width="72" height="72" alt="" loading="lazy" decoding="async" />
      <span className="text-xs">نماد اعتماد الکترونیکی</span>
      {nearFooter && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={`https://trustseal.enamad.ir/logo.aspx?${sealQuery}`}
          referrerPolicy="origin"
          code="3QpV3mTKcpgndtSpIuHO8XRpxOebq9xM"
          alt=""
          loading="lazy"
          decoding="async"
          fetchPriority="low"
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(false)}
          className={`absolute inset-0 h-full w-full bg-white object-contain p-2 ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </a>
  );
}
