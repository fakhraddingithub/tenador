/**
 * robots.txt ِ سایت — متنی که در پنل سئو ویرایش می‌شود. تا اولین ذخیره همین
 * پیش‌فرض سرو می‌شود (دقیقاً همان خروجیِ قبلیِ src/app/robots.js). خالص، بدونِ دیتابیس.
 */
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://tenador.com").replace(/\/+$/, "");

export const ROBOTS_SETTING_KEY = "seo_robots";
export const ROBOTS_MAX_LENGTH = 50000;

const paginatedPaths = ["/products", "/collection/*", ...["tennis", "padel", "badminton", "squash", "beachtennis", "pickleball", "ping-pong"].flatMap((sport) => [`/${sport}`, `/${sport}/*`])];

/** همان قواعدِ robots.js ِ قبلی (تستِ productSeo معنای آن‌ها را قفل کرده است). */
export const DEFAULT_ROBOTS_RULE = {
  userAgent: "*",
  // Next.js adds ?dpl=... to CSS/JS URLs. This more-specific rule
  // keeps rendering assets crawlable despite the query-string block.
  allow: [
    "/",
    "/_next/static/",
    // Public product batches are needed to render the rest of brand listings.
    // Include the query delimiter so other API paths are not allowed.
    "/api/brands/grouped?",
    ...paginatedPaths.map((path) => `${path}?page=*$`),
  ],
  disallow: [
    "/p-admin/",
    "/p-user/",
    "/api/",
    "/checkout/",
    "/cart/",
    "/login-register",
    "/auth/",
    // Limit crawling of parameterized pages; static assets are allowed above.
    // A crawl restriction does not itself prevent URL indexing.
    "/*?*",
    ...paginatedPaths.map((path) => `${path}?page=*&*$`),
  ],
};

// قالبِ resolveRobots ِ خودِ Next، تا متنِ پیش‌فرض بایت‌به‌بایت همان قبلی باشد.
export const DEFAULT_ROBOTS_TXT = [
  `User-Agent: ${DEFAULT_ROBOTS_RULE.userAgent}`,
  ...DEFAULT_ROBOTS_RULE.allow.map((item) => `Allow: ${item}`),
  ...DEFAULT_ROBOTS_RULE.disallow.map((item) => `Disallow: ${item}`),
  "",
  `Host: ${SITE_URL}`,
  `Sitemap: ${SITE_URL}/sitemap.xml`,
  "",
].join("\n");

const DIRECTIVES = new Set(["user-agent", "allow", "disallow", "crawl-delay", "sitemap", "host", "clean-param"]);
const GROUP_RULES = new Set(["allow", "disallow", "crawl-delay", "clean-param"]);
const bareHost = (host) => host.replace(/^www\./i, "").toLowerCase();
const SITE_HOST = bareHost(new URL(SITE_URL).host);

/** @returns {{ text: string, errors: string[], warnings: string[] }} — text نرمال‌شده (LF، بدونِ فاصله‌ی انتهای خط). */
export function validateRobotsTxt(input) {
  const errors = [];
  const warnings = [];
  const raw = typeof input === "string" ? input : "";
  const lines = raw.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/\s+$/, ""));
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  const text = lines.length ? `${lines.join("\n")}\n` : "";

  if (!text.trim()) return { text, errors: ["متنِ robots.txt خالی است."], warnings };
  if (text.length > ROBOTS_MAX_LENGTH) errors.push(`robots.txt بیش از ${ROBOTS_MAX_LENGTH} نویسه است.`);

  let agents = [];
  let lastWasAgent = false;
  let hasSiteSitemap = false;
  lines.forEach((line, index) => {
    const content = line.replace(/#.*$/, "").trim();
    if (!content) return;
    const n = index + 1;
    const colon = content.indexOf(":");
    if (colon < 1) {
      errors.push(`خطِ ${n}: «${content}» قالبِ «نام: مقدار» ندارد.`);
      return;
    }
    const name = content.slice(0, colon).trim();
    const value = content.slice(colon + 1).trim();
    const key = name.toLowerCase();
    if (!DIRECTIVES.has(key)) {
      errors.push(`خطِ ${n}: دستورِ ناشناخته «${name}».`);
      return;
    }
    if (key === "user-agent") {
      if (!value) errors.push(`خطِ ${n}: User-agent بدونِ مقدار.`);
      agents = lastWasAgent ? [...agents, value] : [value];
      lastWasAgent = true;
      return;
    }
    lastWasAgent = false;
    if (GROUP_RULES.has(key) && agents.length === 0) {
      errors.push(`خطِ ${n}: «${name}» پیش از هر User-agent آمده است.`);
      return;
    }
    if ((key === "allow" || key === "disallow") && value && !value.startsWith("/") && !value.startsWith("*")) {
      errors.push(`خطِ ${n}: مسیرِ «${name}» باید با / شروع شود.`);
    }
    if (key === "disallow" && value === "/" && agents.includes("*")) {
      warnings.push(`خطِ ${n}: «Disallow: /» برای همه‌ی خزنده‌ها کلِ سایت را از خزش خارج می‌کند.`);
    }
    if (key === "sitemap") {
      let url = null;
      try { url = new URL(value); } catch { /* نامعتبر */ }
      if (!url || url.protocol !== "https:" || bareHost(url.host) !== SITE_HOST) {
        errors.push(`خطِ ${n}: آدرسِ Sitemap باید یک آدرسِ کاملِ https روی همین سایت باشد.`);
      } else if (url.pathname === "/sitemap.xml") {
        hasSiteSitemap = true;
      }
    }
  });
  if (!hasSiteSitemap) errors.push(`robots.txt باید خطِ «Sitemap: ${SITE_URL}/sitemap.xml» را داشته باشد.`);
  return { text, errors, warnings };
}
