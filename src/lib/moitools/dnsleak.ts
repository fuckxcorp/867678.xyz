import { fetchWithTimeout } from "./network";

interface DnsProbe {
  ip?: Record<string, number>;
}

interface IpinfoLite {
  asn?: string;
  as_name?: string;
  asname?: string;
  country?: string;
  country_code?: string;
}

interface ResolverView {
  ip: string;
  flag: string;
  country: string;
  asn: string;
}

const PROBES = 10;

const json = async <T>(url: string, signal?: AbortSignal): Promise<T> => {
  const response = await fetchWithTimeout(url, { cache: "no-store", signal });
  if (!response.ok)
    throw new Error(`${response.status} ${response.statusText}`);
  return response.json() as Promise<T>;
};

const flagOf = (code: string): string => {
  const country = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) return "";
  return String.fromCodePoint(
    ...[...country].map((letter) => 0x1f1e6 - 65 + letter.charCodeAt(0)),
  );
};

const lookup = async (
  ip: string,
  signal?: AbortSignal,
): Promise<IpinfoLite> => {
  try {
    return await json<IpinfoLite>(
      `https://api.ipinfo.io/lite/${encodeURIComponent(ip)}?token=eee846770ad167`,
      signal,
    );
  } catch {
    return {};
  }
};

const detectResolvers = async (signal: AbortSignal): Promise<string[]> => {
  const session = Array.from(
    crypto.getRandomValues(new Uint8Array(20)),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");
  const results = await Promise.allSettled(
    Array.from({ length: PROBES }, (_, index) =>
      json<DnsProbe>(
        `https://${session}-${index + 1}.ipleak.net/dnsdetection/`,
        signal,
      ),
    ),
  );
  signal.throwIfAborted();
  if (results.every((result) => result.status === "rejected")) {
    throw new Error("DNS detection service unavailable");
  }

  const resolvers = new Set<string>();
  for (const result of results) {
    if (result.status === "fulfilled" && result.value.ip) {
      for (const ip of Object.keys(result.value.ip)) resolvers.add(ip);
    }
  }
  return [...resolvers];
};

const setState = (state: "wait" | "ok" | "fail"): void => {
  document.getElementById("dns-results")?.setAttribute("data-state", state);
};

const setList = (nodes: HTMLElement[]): void => {
  const list = document.getElementById("dns-resolvers");
  if (!list) return;
  list.replaceChildren(...nodes);
};

const emptyItem = (label: string): HTMLLIElement => {
  const item = document.createElement("li");
  item.className = "dns-empty";
  item.textContent = label;
  return item;
};

const resolverItem = (view: ResolverView): HTMLLIElement => {
  const item = document.createElement("li");
  item.className = "dns-resolver";

  const country = document.createElement("span");
  country.className = "dns-resolver-country";
  country.textContent = [view.flag, view.country].filter(Boolean).join(" ");

  const ip = document.createElement("span");
  ip.className = "dns-resolver-ip";
  ip.textContent = view.ip;

  const meta = document.createElement("span");
  meta.className = "dns-resolver-meta";
  meta.textContent = `运营商：${view.asn}`;

  item.append(country, ip, meta);
  return item;
};

const enrich = async (
  ip: string,
  signal: AbortSignal,
): Promise<ResolverView> => {
  const info = await lookup(ip, signal);
  const code = info.country_code || "";
  return {
    ip,
    flag: flagOf(code),
    country: info.country || code || "未知地区",
    asn:
      [info.asn, info.as_name || info.asname].filter(Boolean).join(" ") ||
      "未知",
  };
};

const run = async (signal: AbortSignal): Promise<void> => {
  setState("wait");
  setList([emptyItem("正在探测 DNS 出口…")]);

  try {
    const resolvers = await detectResolvers(signal);
    if (resolvers.length === 0) {
      setList([emptyItem("未检测到 DNS 递归服务器")]);
      setState("fail");
      return;
    }

    const views = await Promise.all(resolvers.map((ip) => enrich(ip, signal)));
    signal.throwIfAborted();
    setList(views.map(resolverItem));
    setState("ok");
  } catch (error) {
    if (signal.aborted) throw error;
    setList([emptyItem("DNS 探测服务暂不可用")]);
    setState("fail");
  }
};

export const initDns = async (signal: AbortSignal): Promise<void> => {
  const root = document.getElementById("dns-results");
  if (!root || root.dataset.bound === "true") return;
  await run(signal);
  root.dataset.bound = "true";
};
