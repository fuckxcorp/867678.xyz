import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import type { Loader, LoaderContext } from "astro/loaders";
import { getMd } from "./lib/get-markdown";
import {
  HOME_ENTRIES,
  PROJECT_ENTRIES,
  type ContentEntryMeta,
} from "./data/url";

const mdLoader = (entries: ContentEntryMeta[]): Loader => ({
  name: "get-markdown",
  load: async (context: LoaderContext) => {
    context.store.clear();
    const remoteEntries = await Promise.all(
      entries.map(async (entry) => ({
        entry,
        markdown: await getMd(entry.url),
      })),
    );

    for (const { entry, markdown } of remoteEntries) {
      const rendered = await context.renderMarkdown(markdown);
      const data = await context.parseData({
        id: entry.id,
        data: {
          title: entry.title,
          navLabel: entry.navLabel,
          repoUrl: entry.repoUrl,
          categoryLabel: entry.categoryLabel,
        },
      });
      context.store.set({ id: entry.id, data, rendered });
    }
  },
});

const entrySchema = z.object({
  title: z.string(),
  navLabel: z.string(),
  repoUrl: z.url().optional(),
  categoryLabel: z.string().optional(),
});

export const collections = {
  projects: defineCollection({
    loader: mdLoader(PROJECT_ENTRIES),
    schema: entrySchema,
  }),
  home: defineCollection({
    loader: mdLoader(HOME_ENTRIES),
    schema: entrySchema,
  }),
};
