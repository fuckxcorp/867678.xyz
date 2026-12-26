export type NavCategoryId = "orgmio" | "mlga" | "softwares";

export interface ContentEntryMeta {
  id: string;
  collection: "home" | "projects";
  title: string;
  navLabel: string;
  url: string;
  repoUrl?: string;
  category?: NavCategoryId;
  categoryLabel?: string;
}

export interface SiteNavLink {
  href: string;
  label: string;
  description?: string;
  keywords?: string[];
}

export interface SiteNavGroup {
  id: string;
  label: string;
  items: SiteNavLink[];
}

export const SITE_META = {
  name: "MoAEIOU",
  domain: "867678.xyz",
  titleSuffix: "MoAEIOU",
  description:
    "MoAEIOU 的个人网站——收录 MIO 家族、OpenWrt / LuCI 项目、开源软件与 MoITools。",
  copyrightYear: 2026,
} as const;

export const HOME_ENTRIES: ContentEntryMeta[] = [
  {
    id: "home",
    collection: "home",
    title: "首页",
    navLabel: "首页",
    url: "https://raw.githubusercontent.com/moaeiou/moaeiou/refs/heads/main/README.md",
    repoUrl: "https://github.com/moaeiou/moaeiou",
  },
];

export const PROJECT_ENTRIES: ContentEntryMeta[] = [
  {
    id: "mio",
    collection: "projects",
    title: "The MIO Protocol",
    navLabel: "MIO",
    url: "https://raw.githubusercontent.com/orgmio/mio/refs/heads/main/README.md",
    repoUrl: "https://github.com/orgmio/mio",
    category: "orgmio",
    categoryLabel: "MIO 家族",
  },
  {
    id: "cubo",
    collection: "projects",
    title: "Cubo FC",
    navLabel: "Cubo",
    url: "https://raw.githubusercontent.com/orgmio/libcubo/refs/heads/main/README.md",
    repoUrl: "https://github.com/orgmio/libcubo",
    category: "orgmio",
    categoryLabel: "MIO 家族",
  },
  {
    id: "mcry",
    collection: "projects",
    title: "MCRY",
    navLabel: "MCRY",
    url: "https://raw.githubusercontent.com/orgmio/mcry/refs/heads/main/README.md",
    repoUrl: "https://github.com/orgmio/mcry",
    category: "orgmio",
    categoryLabel: "MIO 家族",
  },
  {
    id: "qcsh",
    collection: "projects",
    title: "QUICShell",
    navLabel: "QUICShell",
    url: "https://raw.githubusercontent.com/orgmio/qcsh/refs/heads/main/README.md",
    repoUrl: "https://github.com/orgmio/qcsh",
    category: "orgmio",
    categoryLabel: "MIO 家族",
  },
  {
    id: "cv",
    collection: "projects",
    title: "CV",
    navLabel: "CV",
    url: "https://raw.githubusercontent.com/orgmio/cv/refs/heads/main/README.md",
    repoUrl: "https://github.com/orgmio/cv",
    category: "orgmio",
    categoryLabel: "MIO 家族",
  },
  {
    id: "luci-app-oplist",
    collection: "projects",
    title: "LuCI-APP-OpenList",
    navLabel: "OpenList",
    url: "https://raw.githubusercontent.com/morouter/luci-app-oplist/refs/heads/main/README.md",
    repoUrl: "https://github.com/morouter/luci-app-oplist",
    category: "mlga",
    categoryLabel: "OpenWrt / LuCI",
  },
  {
    id: "luci-app-rsop",
    collection: "projects",
    title: "LuCI-APP-Rustdesk for OpenWrt",
    navLabel: "Rustdesk for OpenWrt",
    url: "https://raw.githubusercontent.com/morouter/luci-app-rsop/refs/heads/main/README.md",
    repoUrl: "https://github.com/morouter/luci-app-rsop",
    category: "mlga",
    categoryLabel: "OpenWrt / LuCI",
  },
  {
    id: "luci-app-pm",
    collection: "projects",
    title: "LuCI-APP-PowerManager",
    navLabel: "PowerManager",
    url: "https://raw.githubusercontent.com/morouter/luci-app-pm/refs/heads/main/README.md",
    repoUrl: "https://github.com/morouter/luci-app-pm",
    category: "mlga",
    categoryLabel: "OpenWrt / LuCI",
  },
  {
    id: "ft",
    collection: "projects",
    title: "FancyIndex-Theme",
    navLabel: "FancyIndex-Theme",
    url: "https://raw.githubusercontent.com/moaeiou/ft/refs/heads/main/README.md",
    repoUrl: "https://github.com/moaeiou/ft",
    category: "softwares",
    categoryLabel: "开源软件",
  },
  {
    id: "go-rustdesk-server",
    collection: "projects",
    title: "Go Rustdesk Server",
    navLabel: "Go Rustdesk Server",
    url: "https://raw.githubusercontent.com/moaeiou/go-rustdesk-server/refs/heads/main/README.md",
    repoUrl: "https://github.com/moaeiou/go-rustdesk-server",
    category: "softwares",
    categoryLabel: "开源软件",
  },
];

export const entryHref = (entry: ContentEntryMeta): string => {
  if (entry.collection === "home") return "/";
  return `/${entry.collection}/${entry.id}`;
};

const activeSoftwares = PROJECT_ENTRIES.filter(
  (p) => p.category === "softwares",
);
const orgmioProjects = PROJECT_ENTRIES.filter((p) => p.category === "orgmio");
const mlgaProjects = PROJECT_ENTRIES.filter((p) => p.category === "mlga");

const repoSlug = (url?: string): string =>
  url ? url.replace(/^https?:\/\/github\.com\//, "") : "";

export const NAV_SECTIONS: SiteNavGroup[] = [
  {
    id: "overview",
    label: "总览",
    items: [
      {
        href: "/",
        label: "首页",
        keywords: ["home", "首页", "about", "简介"],
      },
      {
        href: "/projects",
        label: "全部项目",
        keywords: ["projects", "项目", "仓库", "开源"],
      },
    ],
  },
  {
    id: "tools",
    label: "工具",
    items: [
      {
        href: "/tools/moitools",
        label: "MoITools",
        description: "IP / ASN、HTTP/3、WebRTC/DNS 泄漏检测与测速",
        keywords: [
          "moitools",
          "工具",
          "测速",
          "ip",
          "dns",
          "webrtc",
          "speedtest",
        ],
      },
    ],
  },
  {
    id: "orgmio",
    label: "MIO 家族",
    items: orgmioProjects.map((item) => ({
      href: entryHref(item),
      label: item.navLabel,
      description: repoSlug(item.repoUrl),
      keywords: [item.id, item.title, repoSlug(item.repoUrl)],
    })),
  },
  {
    id: "mlga",
    label: "OpenWrt / LuCI",
    items: mlgaProjects.map((item) => ({
      href: entryHref(item),
      label: item.navLabel,
      description: repoSlug(item.repoUrl),
      keywords: [item.id, item.title, repoSlug(item.repoUrl)],
    })),
  },
  {
    id: "softwares",
    label: "开源软件",
    items: activeSoftwares.map((item) => ({
      href: entryHref(item),
      label: item.navLabel,
      description: repoSlug(item.repoUrl),
      keywords: [item.id, item.title, repoSlug(item.repoUrl)],
    })),
  },
];

export interface SearchableItem {
  href: string;
  label: string;
  group: string;
  description: string;
  keywords: string;
}

export const SEARCH_ITEMS: SearchableItem[] = NAV_SECTIONS.flatMap((section) =>
  section.items.map((item) => ({
    href: item.href,
    label: item.label,
    group: section.label,
    description: item.description ?? "",
    keywords: [
      item.label,
      section.label,
      item.description ?? "",
      ...(item.keywords ?? []),
    ]
      .join(" ")
      .toLowerCase(),
  })),
);
