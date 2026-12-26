export {};

let stop: (() => void) | undefined;

const initTables = (): void => {
  stop?.();

  const toc = document.querySelector<HTMLElement>(".toc");
  const links = Array.from(
    document.querySelectorAll<HTMLAnchorElement>(".toc .toc-item a"),
  );
  if (!links.length) return;

  const headings = links.flatMap((link) => {
    const id = link.getAttribute("href")?.slice(1);
    const heading = id ? document.getElementById(id) : null;
    return heading ? [heading] : [];
  });
  if (!headings.length) return;

  let activeId = "";
  let rafId = 0;

  const setActive = (id: string): void => {
    if (id === activeId) return;
    activeId = id;

    links.forEach((link) => {
      const on = link.getAttribute("href") === `#${id}`;
      link.classList.toggle("active", on);
      if (on) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });

    const active = toc?.querySelector<HTMLElement>("a.active");
    if (!toc || !active) return;
    if (id === headings[0].id) {
      toc.scrollTop = 0;
      return;
    }
    const tocBox = toc.getBoundingClientRect();
    const linkBox = active.getBoundingClientRect();
    if (linkBox.top < tocBox.top) toc.scrollTop -= tocBox.top - linkBox.top;
    else if (linkBox.bottom > tocBox.bottom)
      toc.scrollTop += linkBox.bottom - tocBox.bottom;
  };

  const sync = (): void => {
    rafId = 0;
    if (window.scrollY <= 16) {
      setActive(headings[0].id);
      return;
    }

    const atBottom =
      window.scrollY + window.innerHeight >=
      document.documentElement.scrollHeight - 24;
    if (atBottom) {
      setActive(headings[headings.length - 1].id);
      return;
    }

    const marker = 110;
    let current = headings[0];
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= marker) current = heading;
      else break;
    }
    setActive(current.id);
  };

  const scheduleSync = (): void => {
    if (rafId) return;
    rafId = window.requestAnimationFrame(sync);
  };

  // Close mobile TOC after tapping a link
  const mobileToc = document.querySelector<HTMLDetailsElement>(".toc-mobile");
  const onMobileClick = (e: Event) => {
    if ((e.target as HTMLElement | null)?.closest("a") && mobileToc) {
      mobileToc.open = false;
    }
  };
  mobileToc?.addEventListener("click", onMobileClick);

  window.addEventListener("scroll", scheduleSync, { passive: true });
  window.addEventListener("resize", scheduleSync, { passive: true });
  sync();

  stop = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener("scroll", scheduleSync);
    window.removeEventListener("resize", scheduleSync);
    mobileToc?.removeEventListener("click", onMobileClick);
  };
};

document.addEventListener("astro:page-load", initTables);
