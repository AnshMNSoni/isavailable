import { pathToFileURL } from "node:url";
const GITHUB_USERNAME_RE = /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/;
class GitHubChecker {
  id = "github";
  name = "GitHub";
  method = "direct_api";
  async check(query, context) {
    const slug = query.slug;
    const searchPageUrl = `https://github.com/search?q=${encodeURIComponent(slug)}&type=repositories`;
    const headers = {
      Accept: "application/vnd.github+json"
    };
    const userPromise = GITHUB_USERNAME_RE.test(slug) ? context.fetchFn(
      `https://api.github.com/users/${encodeURIComponent(slug)}`,
      { method: "GET", headers, signal: context.signal }
    ) : Promise.resolve(null);
    const repoPromise = context.fetchFn(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`${slug} in:name`)}&per_page=5`,
      { method: "GET", headers, signal: context.signal }
    );
    const [userRes, repoRes] = await Promise.allSettled([
      userPromise,
      repoPromise
    ]);
    let userExists = false;
    let userCheckUncertain = false;
    let userRateLimited = false;
    if (userRes.status === "fulfilled" && userRes.value !== null) {
      const res = userRes.value;
      if (res.status === 200) {
        userExists = true;
      } else if (res.status === 403 || res.status === 429) {
        userRateLimited = true;
        userCheckUncertain = true;
      } else if (res.status !== 404) {
        userCheckUncertain = true;
      }
    } else if (userRes.status === "rejected") {
      userCheckUncertain = true;
    } else if (!GITHUB_USERNAME_RE.test(slug)) {
      userCheckUncertain = true;
    }
    if (userExists) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "taken",
        method: this.method,
        summary: `GitHub user or organization "${slug}" already exists.`,
        url: `https://github.com/${encodeURIComponent(slug)}`
      };
    }
    let exactRepo = null;
    let repoCheckUncertain = false;
    let repoRateLimited = false;
    if (repoRes.status === "fulfilled") {
      const res = repoRes.value;
      if (res.status === 200) {
        try {
          const data = await res.json();
          if (Array.isArray(data?.items)) {
            const match = data.items.find(
              (item) => typeof item.name === "string" && item.name.toLowerCase() === slug.toLowerCase() && typeof item.html_url === "string"
            );
            if (match) {
              exactRepo = {
                fullName: typeof match.full_name === "string" ? match.full_name : slug,
                url: match.html_url
              };
            }
          } else {
            repoCheckUncertain = true;
          }
        } catch {
          repoCheckUncertain = true;
        }
      } else if (res.status === 403 || res.status === 429) {
        repoRateLimited = true;
        repoCheckUncertain = true;
      } else {
        repoCheckUncertain = true;
      }
    } else {
      repoCheckUncertain = true;
    }
    if (exactRepo) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "taken",
        method: this.method,
        summary: `Repository "${exactRepo.fullName}" matches this name on GitHub.`,
        url: exactRepo.url
      };
    }
    if (userRateLimited || repoRateLimited) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: "GitHub API rate limit exceeded. Verify manually via GitHub search.",
        url: searchPageUrl
      };
    }
    if (userCheckUncertain || repoCheckUncertain) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: "Could not complete all GitHub checks reliably. Verify manually.",
        url: searchPageUrl
      };
    }
    return {
      platformId: this.id,
      platformName: this.name,
      status: "likely_available",
      method: this.method,
      summary: "No matching GitHub user/org or exact public repository name found.",
      url: searchPageUrl
    };
  }
}
class ManualVerificationChecker {
  id;
  name;
  method = "manual_only";
  spec;
  constructor(spec) {
    this.id = spec.id;
    this.name = spec.name;
    this.spec = spec;
  }
  async check(query, _context) {
    return {
      platformId: this.id,
      platformName: this.name,
      status: "uncertain",
      method: this.method,
      summary: this.spec.summary,
      url: this.spec.buildUrl(query)
    };
  }
}
const PHASE1_MANUAL_PLATFORMS = [
  {
    id: "reddit",
    name: "Reddit",
    buildUrl: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q.trimmed)}`,
    summary: "Manual check required: unauthenticated Reddit API requests are restricted."
  },
  {
    id: "instagram",
    name: "Instagram",
    buildUrl: (q) => `https://www.instagram.com/${encodeURIComponent(q.slug)}/`,
    summary: "Manual check required: Instagram blocks unauthenticated profile verification."
  },
  {
    id: "x",
    name: "X (Twitter)",
    buildUrl: (q) => `https://x.com/${encodeURIComponent(q.slug)}`,
    summary: "Manual check required: X restricts unauthenticated account lookups."
  },
  {
    id: "tiktok",
    name: "TikTok",
    buildUrl: (q) => `https://www.tiktok.com/@${encodeURIComponent(q.slug)}`,
    summary: "Manual check required: TikTok restricts unauthenticated profile checks."
  }
];
function createManualSocialCheckers() {
  return PHASE1_MANUAL_PLATFORMS.map(
    (spec) => new ManualVerificationChecker(spec)
  );
}
const NPM_PACKAGE_NAME_RE = /^[a-z0-9][a-z0-9._-]{0,213}$/;
class NpmChecker {
  id = "npm";
  name = "npm";
  method = "direct_api";
  async check(query, context) {
    const pkgName = query.slug;
    const searchUrl = `https://www.npmjs.com/search?q=${encodeURIComponent(pkgName)}`;
    if (!NPM_PACKAGE_NAME_RE.test(pkgName)) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `"${pkgName}" is not a valid unscoped npm package name.`,
        url: searchUrl
      };
    }
    const endpoint = `https://registry.npmjs.org/${encodeURIComponent(pkgName)}`;
    const response = await context.fetchFn(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: context.signal
    });
    if (response.status === 200) {
      let packageDisplayName = pkgName;
      try {
        const data = await response.json();
        if (typeof data?.name === "string" && data.name) {
          packageDisplayName = data.name;
        }
      } catch {
      }
      return {
        platformId: this.id,
        platformName: this.name,
        status: "taken",
        method: this.method,
        summary: `Package "${packageDisplayName}" is published on npm.`,
        url: `https://www.npmjs.com/package/${encodeURIComponent(pkgName)}`
      };
    }
    if (response.status === 404) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "likely_available",
        method: this.method,
        summary: "No package found on npm (HTTP 404). Similar or reserved names may still be blocked.",
        url: searchUrl
      };
    }
    if (response.status === 429) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: "npm registry rate limit exceeded (HTTP 429).",
        url: searchUrl
      };
    }
    return {
      platformId: this.id,
      platformName: this.name,
      status: "uncertain",
      method: this.method,
      summary: `Unexpected response from npm registry (HTTP ${response.status}).`,
      url: searchUrl
    };
  }
}
const PYPI_NAME_RE = /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/;
function normalizePypiName(name) {
  return name.toLowerCase().replace(/[-_.]+/g, "-");
}
class PypiChecker {
  id = "pypi";
  name = "PyPI";
  method = "direct_api";
  async check(query, context) {
    const rawSlug = query.slug;
    const searchUrl = `https://pypi.org/search/?q=${encodeURIComponent(rawSlug)}`;
    if (!PYPI_NAME_RE.test(rawSlug)) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `"${rawSlug}" is not a valid PyPI project name.`,
        url: searchUrl
      };
    }
    const normalized = normalizePypiName(rawSlug);
    const endpoint = `https://pypi.org/pypi/${encodeURIComponent(normalized)}/json`;
    const response = await context.fetchFn(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: context.signal
    });
    if (response.status === 200) {
      let projectName = normalized;
      try {
        const data = await response.json();
        if (typeof data?.info?.name === "string" && data.info.name) {
          projectName = data.info.name;
        } else {
          return {
            platformId: this.id,
            platformName: this.name,
            status: "uncertain",
            method: this.method,
            summary: "PyPI returned HTTP 200 with an unexpected JSON shape.",
            url: `https://pypi.org/project/${encodeURIComponent(normalized)}/`
          };
        }
      } catch {
        return {
          platformId: this.id,
          platformName: this.name,
          status: "uncertain",
          method: this.method,
          summary: "PyPI returned HTTP 200 with malformed JSON.",
          url: searchUrl
        };
      }
      return {
        platformId: this.id,
        platformName: this.name,
        status: "taken",
        method: this.method,
        summary: `Project "${projectName}" is published on PyPI.`,
        url: `https://pypi.org/project/${encodeURIComponent(projectName)}/`
      };
    }
    if (response.status === 404) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "likely_available",
        method: this.method,
        summary: "No project found on PyPI (HTTP 404). Reserved or prohibited names may still be blocked.",
        url: searchUrl
      };
    }
    if (response.status === 429) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: "PyPI rate limit exceeded (HTTP 429).",
        url: searchUrl
      };
    }
    return {
      platformId: this.id,
      platformName: this.name,
      status: "uncertain",
      method: this.method,
      summary: `Unexpected response from PyPI (HTTP ${response.status}).`,
      url: searchUrl
    };
  }
}
const DEFAULT_DOMAIN_TLDS = ["com", "org", "net", "dev", "io", "ai"];
const IANA_RDAP_BOOTSTRAP_URL = "https://data.iana.org/rdap/dns.json";
const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
function parseIanaBootstrap(data) {
  const map = /* @__PURE__ */ new Map();
  if (!data || typeof data !== "object") {
    return map;
  }
  const services = data.services;
  if (!Array.isArray(services)) {
    return map;
  }
  for (const entry of services) {
    if (!Array.isArray(entry) || entry.length < 2) {
      continue;
    }
    const [tlds, urls] = entry;
    if (!Array.isArray(tlds) || !Array.isArray(urls)) {
      continue;
    }
    const baseUrl = urls.find(
      (u) => typeof u === "string" && u.startsWith("https://")
    ) ?? urls.find((u) => typeof u === "string" && u.startsWith("http://"));
    if (!baseUrl) {
      continue;
    }
    for (const tld of tlds) {
      if (typeof tld === "string" && tld) {
        map.set(tld.toLowerCase(), baseUrl.replace(/\/+$/, ""));
      }
    }
  }
  return map;
}
class RdapBootstrapResolver {
  cachedMap = null;
  inflight = null;
  async getServiceUrl(tld, fetchFn, signal) {
    if (this.cachedMap) {
      return this.cachedMap.get(tld.toLowerCase()) ?? null;
    }
    if (!this.inflight) {
      this.inflight = this.load(fetchFn, signal).finally(() => {
        this.inflight = null;
      });
    }
    const map = await this.inflight;
    return map.get(tld.toLowerCase()) ?? null;
  }
  async load(fetchFn, signal) {
    const response = await fetchFn(IANA_RDAP_BOOTSTRAP_URL, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal
    });
    if (response.status !== 200) {
      throw new Error(`IANA RDAP bootstrap returned HTTP ${response.status}`);
    }
    const json = await response.json();
    const map = parseIanaBootstrap(json);
    if (map.size === 0) {
      throw new Error("IANA RDAP bootstrap contained no valid services");
    }
    this.cachedMap = map;
    return map;
  }
}
class RdapDomainChecker {
  id;
  name;
  method = "rdap";
  tld;
  resolver;
  constructor(tld, resolver) {
    this.tld = tld.toLowerCase().replace(/^\./, "");
    this.id = `domain-${this.tld}`;
    this.name = `Domain (.${this.tld})`;
    this.resolver = resolver;
  }
  async check(query, context) {
    const label = query.slug;
    const domain = `${label}.${this.tld}`;
    const icannLookupUrl = `https://lookup.icann.org/en/lookup?name=${encodeURIComponent(domain)}`;
    if (!DOMAIN_LABEL_RE.test(label)) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `"${label}" is not a valid DNS label for .${this.tld}.`,
        url: icannLookupUrl
      };
    }
    let baseUrl;
    try {
      baseUrl = await this.resolver.getServiceUrl(
        this.tld,
        context.fetchFn,
        context.signal
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Bootstrap load failed";
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `Unable to resolve authoritative RDAP server (${msg}).`,
        url: icannLookupUrl
      };
    }
    if (!baseUrl) {
      return this.checkViaDnsFallback(domain, icannLookupUrl, context);
    }
    const endpoint = `${baseUrl}/domain/${encodeURIComponent(domain)}`;
    const response = await context.fetchFn(endpoint, {
      method: "GET",
      headers: { Accept: "application/rdap+json, application/json" },
      signal: context.signal
    });
    if (response.status === 200) {
      try {
        const data = await response.json();
        if (data && (data.objectClassName === "domain" || typeof data.ldhName === "string")) {
          return {
            platformId: this.id,
            platformName: this.name,
            status: "taken",
            method: this.method,
            summary: `${domain} is registered (RDAP record found).`,
            url: icannLookupUrl
          };
        }
      } catch {
        return {
          platformId: this.id,
          platformName: this.name,
          status: "uncertain",
          method: this.method,
          summary: `RDAP server returned HTTP 200 with malformed JSON for ${domain}.`,
          url: icannLookupUrl
        };
      }
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `RDAP server returned HTTP 200 with an unexpected payload for ${domain}.`,
        url: icannLookupUrl
      };
    }
    if (response.status === 404) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "likely_available",
        method: this.method,
        summary: `No RDAP record found for ${domain} (HTTP 404). Reserved or premium names may still be unavailable.`,
        url: icannLookupUrl
      };
    }
    if (response.status === 429 || response.status === 403) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `RDAP server rate-limited or blocked the request (HTTP ${response.status}).`,
        url: icannLookupUrl
      };
    }
    return {
      platformId: this.id,
      platformName: this.name,
      status: "uncertain",
      method: this.method,
      summary: `Ambiguous RDAP response for ${domain} (HTTP ${response.status}).`,
      url: icannLookupUrl
    };
  }
  async checkViaDnsFallback(domain, icannLookupUrl, context) {
    const dohUrl = `https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=NS`;
    try {
      const res = await context.fetchFn(dohUrl, {
        method: "GET",
        headers: { Accept: "application/dns-json" },
        signal: context.signal
      });
      if (res.status === 200) {
        const data = await res.json();
        if (data?.Status === 0 && Array.isArray(data.Answer) && data.Answer.length > 0) {
          return {
            platformId: this.id,
            platformName: this.name,
            status: "taken",
            method: "dns",
            summary: `${domain} has active DNS NS records (RDAP unavailable for .${this.tld}).`,
            url: icannLookupUrl
          };
        }
      }
    } catch {
    }
    return {
      platformId: this.id,
      platformName: this.name,
      status: "uncertain",
      method: "dns",
      summary: `No authoritative RDAP service for .${this.tld}, and no active DNS NS records observed. Verify manually.`,
      url: icannLookupUrl
    };
  }
}
function createDefaultDomainCheckers() {
  const resolver = new RdapBootstrapResolver();
  return DEFAULT_DOMAIN_TLDS.map(
    (tld) => new RdapDomainChecker(tld, resolver)
  );
}
class WikipediaChecker {
  id = "wikipedia";
  name = "Wikipedia";
  method = "search_api";
  async check(query, context) {
    const term = query.trimmed;
    const searchUrl = `https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(term)}`;
    const endpoint = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(term)}&list=search&srsearch=${encodeURIComponent(term)}&srlimit=3&format=json&origin=*`;
    const response = await context.fetchFn(endpoint, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: context.signal
    });
    if (response.status === 429) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: "Wikipedia API rate limit exceeded (HTTP 429).",
        url: searchUrl
      };
    }
    if (response.status !== 200) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: `Unexpected response from Wikipedia API (HTTP ${response.status}).`,
        url: searchUrl
      };
    }
    let data;
    try {
      data = await response.json();
    } catch {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "uncertain",
        method: this.method,
        summary: "Wikipedia API returned malformed JSON.",
        url: searchUrl
      };
    }
    const pages = data?.query?.pages;
    if (pages && typeof pages === "object") {
      for (const [key, page] of Object.entries(pages)) {
        if (key !== "-1" && page && page.missing === void 0 && typeof page.title === "string") {
          const articleUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, "_"))}`;
          return {
            platformId: this.id,
            platformName: this.name,
            status: "taken",
            method: this.method,
            summary: `Wikipedia article "${page.title}" exists.`,
            url: articleUrl
          };
        }
      }
    }
    const searchHits = Array.isArray(data?.query?.search) ? data.query.search : [];
    const exactSearchHit = searchHits.find(
      (hit) => typeof hit.title === "string" && hit.title.toLowerCase() === term.toLowerCase()
    );
    if (exactSearchHit && typeof exactSearchHit.title === "string") {
      const articleUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(exactSearchHit.title.replace(/ /g, "_"))}`;
      return {
        platformId: this.id,
        platformName: this.name,
        status: "taken",
        method: this.method,
        summary: `Wikipedia article "${exactSearchHit.title}" exists.`,
        url: articleUrl
      };
    }
    if (searchHits.length > 0) {
      return {
        platformId: this.id,
        platformName: this.name,
        status: "likely_available",
        method: this.method,
        summary: `No exact Wikipedia article found (${searchHits.length} related search result${searchHits.length === 1 ? "" : "s"}).`,
        url: searchUrl
      };
    }
    return {
      platformId: this.id,
      platformName: this.name,
      status: "likely_available",
      method: this.method,
      summary: "No matching English Wikipedia article found.",
      url: searchUrl
    };
  }
}
function createPhase1Checkers() {
  return [
    ...createDefaultDomainCheckers(),
    new GitHubChecker(),
    new NpmChecker(),
    new PypiChecker(),
    new WikipediaChecker(),
    ...createManualSocialCheckers()
  ];
}
function normalizeProjectName(raw) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const slug = trimmed.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9._-]/g, "");
  if (!slug) {
    return null;
  }
  return {
    raw,
    trimmed,
    slug
  };
}
function sanitizeUrl(url) {
  if (!url) {
    return null;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}
function normalizeResult(raw) {
  return {
    platformId: raw.platformId,
    platformName: raw.platformName,
    status: raw.status,
    method: raw.method,
    summary: raw.summary.trim() || "No details provided.",
    url: sanitizeUrl(raw.url),
    checkedAt: raw.checkedAt ?? (/* @__PURE__ */ new Date()).toISOString()
  };
}
function normalizeCheckerError(platformId, platformName, method, error, fallbackUrl) {
  const isTimeout = error instanceof DOMException && error.name === "TimeoutError";
  const isAbort = error instanceof DOMException && error.name === "AbortError";
  let summary;
  if (isTimeout) {
    summary = "Request timed out before the platform responded.";
  } else if (isAbort) {
    summary = "Check was cancelled.";
  } else if (error instanceof Error && error.message) {
    summary = `Check failed: ${error.message}`;
  } else {
    summary = "Check failed due to an unexpected error.";
  }
  return normalizeResult({
    platformId,
    platformName,
    status: "uncertain",
    method,
    summary,
    url: fallbackUrl
  });
}
const DEFAULT_TIMEOUT_MS$1 = 1e4;
class CheckOrchestrator {
  checkers;
  fetchFn;
  timeoutMs;
  activeController = null;
  constructor(checkers, options = {}) {
    this.checkers = [...checkers];
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS$1;
  }
  getCheckers() {
    return this.checkers;
  }
  cancelActive() {
    if (this.activeController) {
      this.activeController.abort();
      this.activeController = null;
    }
  }
  async run(rawInput, options = {}) {
    const query = normalizeProjectName(rawInput);
    if (!query) {
      return [];
    }
    this.cancelActive();
    const runController = new AbortController();
    this.activeController = runController;
    const tasks = this.checkers.map(
      (checker) => this.executeSingleChecker(checker, query, runController.signal).then(
        (result) => {
          if (!runController.signal.aborted) {
            options.onResult?.(result);
          }
          return result;
        }
      )
    );
    const results = await Promise.all(tasks);
    if (this.activeController === runController) {
      this.activeController = null;
    }
    return results;
  }
  async executeSingleChecker(checker, query, parentSignal) {
    const timeoutController = new AbortController();
    const timer = setTimeout(() => {
      timeoutController.abort(new DOMException("Timed out", "TimeoutError"));
    }, this.timeoutMs);
    const onParentAbort = () => {
      timeoutController.abort(
        parentSignal.reason ?? new DOMException("Aborted", "AbortError")
      );
    };
    if (parentSignal.aborted) {
      clearTimeout(timer);
      return normalizeCheckerError(
        checker.id,
        checker.name,
        checker.method,
        new DOMException("Aborted", "AbortError")
      );
    }
    parentSignal.addEventListener("abort", onParentAbort, { once: true });
    const context = {
      signal: timeoutController.signal,
      fetchFn: this.fetchFn,
      timeoutMs: this.timeoutMs
    };
    try {
      const raw = await checker.check(query, context);
      return normalizeResult(raw);
    } catch (error) {
      const reason = timeoutController.signal.aborted ? timeoutController.signal.reason : error;
      return normalizeCheckerError(
        checker.id,
        checker.name,
        checker.method,
        reason ?? error
      );
    } finally {
      clearTimeout(timer);
      parentSignal.removeEventListener("abort", onParentAbort);
    }
  }
}
const DEFAULT_TIMEOUT_MS = 1e4;
const STATUS_LABELS = {
  taken: "Taken",
  likely_available: "Likely Available",
  uncertain: "Uncertain"
};
function parseCliArgs(argv) {
  const names = [];
  let json = false;
  let help = false;
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg) continue;
    if (arg === "--json") {
      json = true;
    } else if (arg === "-h" || arg === "--help") {
      help = true;
    } else if (arg === "--timeout") {
      const next = argv[i + 1];
      const parsed = next ? Number(next) : Number.NaN;
      if (Number.isFinite(parsed) && parsed > 0) {
        timeoutMs = parsed;
        i++;
      } else {
        throw new Error("Invalid value for --timeout. Expected a positive number (ms).");
      }
    } else if (arg.startsWith("--timeout=")) {
      const parsed = Number(arg.slice("--timeout=".length));
      if (Number.isFinite(parsed) && parsed > 0) {
        timeoutMs = parsed;
      } else {
        throw new Error("Invalid value for --timeout. Expected a positive number (ms).");
      }
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      names.push(arg);
    }
  }
  return { names, json, help, timeoutMs };
}
function formatMarkdownReport(reports) {
  const sections = [];
  for (const report of reports) {
    const lines = [
      `## ${report.query} (slug: \`${report.slug}\`)`,
      "",
      "| Platform | Status | Method | Details | Verify |",
      "| :--- | :--- | :--- | :--- | :--- |"
    ];
    for (const r of report.results) {
      const status = STATUS_LABELS[r.status];
      const safeSummary = r.summary.replace(/\|/g, "\\|");
      const link = r.url ? `[Verify](${r.url})` : "—";
      lines.push(
        `| ${r.platformName} | **${status}** | \`${r.method}\` | ${safeSummary} | ${link} |`
      );
    }
    sections.push(lines.join("\n"));
  }
  sections.push(
    "> Note: **Likely Available** is not a guarantee — reserved, premium, or unindexed names may still be unavailable. Manually verify social handles and trademarks before launching."
  );
  return sections.join("\n\n");
}
function getUsageText() {
  return [
    "Usage: node check.mjs <name> [name2 ...] [--json] [--timeout <ms>]",
    "",
    "Checks project name availability across domains (RDAP + .io DNS fallback),",
    "GitHub, npm, PyPI, Wikipedia, and provides manual links for social platforms.",
    "",
    "Options:",
    "  --json            Output structured JSON instead of Markdown",
    "  --timeout <ms>    Per-checker timeout in milliseconds (default: 10000)",
    "  -h, --help        Show this help message"
  ].join("\n");
}
async function runChecksForNames(names, timeoutMs = DEFAULT_TIMEOUT_MS, fetchFn) {
  const orchestrator = new CheckOrchestrator(createPhase1Checkers(), {
    timeoutMs,
    fetchFn
  });
  const reports = [];
  for (const rawName of names) {
    const normalized = normalizeProjectName(rawName);
    if (!normalized) {
      continue;
    }
    const results = await orchestrator.run(normalized.trimmed);
    reports.push({
      query: normalized.trimmed,
      slug: normalized.slug,
      results
    });
  }
  return reports;
}
async function main() {
  let parsed;
  try {
    parsed = parseCliArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    console.error("");
    console.error(getUsageText());
    process.exit(1);
  }
  if (parsed.help) {
    console.log(getUsageText());
    return;
  }
  if (parsed.names.length === 0) {
    console.error("Error: Please provide at least one project name.");
    console.error("");
    console.error(getUsageText());
    process.exit(1);
  }
  const reports = await runChecksForNames(parsed.names, parsed.timeoutMs);
  if (reports.length === 0) {
    console.error("Error: No valid project names provided.");
    process.exit(1);
  }
  if (parsed.json) {
    console.log(JSON.stringify(reports, null, 2));
  } else {
    console.log(formatMarkdownReport(reports));
  }
}
const isDirectExecution = typeof process !== "undefined" && typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectExecution) {
  void main().catch((err) => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
export {
  formatMarkdownReport,
  getUsageText,
  parseCliArgs,
  runChecksForNames
};
