import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const blog = defineCollection({
  loader: glob({
    pattern: "**/*.{md,mdx}",
    base: "./src/marketing/content/blog",
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    publishedAt: z.coerce.date(),
    updatedAt: z.coerce.date().optional(),
    author: z.object({
      name: z.string(),
      avatar: z.string().optional(),
      role: z.string().optional(),
    }),
    category: z.enum([
      "engineering",
      "product",
      "compliance",
      "finops",
      "industry",
      "guides",
    ]),
    tags: z.array(z.string()).default([]),
    image: z.string().optional(),
    imageAlt: z.string().optional(),
    featured: z.boolean().default(false),
    draft: z.boolean().default(false),
  }),
});

const docs = defineCollection({
  loader: glob({
    pattern: "**/*.md",
    base: "./src/marketing/content/docs",
  }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    order: z.number(),
    section: z.enum(["guides"]),
    draft: z.boolean().default(false),
  }),
});

export const collections = { blog, docs };
