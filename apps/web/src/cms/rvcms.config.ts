import {
  aiAssistantPlugin,
  consoleEmailAdapter,
  field,
  readingTimePlugin,
  seoFieldsPlugin,
  type DatabaseAdapter,
  type EmailAdapter,
  type RVCMSConfig,
  type StorageAdapter,
} from "@rvcms/core";
import { postgresAdapter } from "@rvcms/db-postgres";
import { sqliteAdapter } from "@rvcms/db-sqlite";
import { createSmtpFromEnv } from "@rvcms/email-smtp";
import {
  createGlobalRevalidateHooks,
  createLocalCMS,
  createRevalidateHooks,
} from "@rvcms/next";
import { localStorageAdapter } from "@rvcms/storage-local";
import { r2StorageAdapter, s3StorageAdapter } from "@rvcms/storage-s3";

function resolveDatabase(): DatabaseAdapter {
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl && databaseUrl.startsWith("postgres")) {
    return postgresAdapter({ connectionString: databaseUrl });
  }
  return sqliteAdapter({
    url: process.env.SQLITE_URL ?? "file:./rvcms.db",
  });
}

function resolveStorage(): StorageAdapter {
  const bucket = process.env.S3_BUCKET;
  const accessKeyId = process.env.S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;

  if (bucket && accessKeyId && secretAccessKey) {
    if (process.env.R2_ACCOUNT_ID) {
      return r2StorageAdapter({
        accountId: process.env.R2_ACCOUNT_ID,
        bucket,
        credentials: { accessKeyId, secretAccessKey },
        publicUrlBase: process.env.S3_PUBLIC_URL,
      });
    }
    return s3StorageAdapter({
      bucket,
      region: process.env.S3_REGION ?? "us-east-1",
      endpoint: process.env.S3_ENDPOINT,
      credentials: { accessKeyId, secretAccessKey },
      publicUrlBase: process.env.S3_PUBLIC_URL,
    });
  }

  return localStorageAdapter({
    directory: "./uploads",
    publicUrlBase: "/api/cms/media/file",
  });
}

function resolveEmail(): EmailAdapter {
  return (
    createSmtpFromEnv(process.env) ??
    consoleEmailAdapter({
      defaultFrom: process.env.SMTP_FROM ?? "rvcms <noreply@rvcms.local>",
    })
  );
}

export function buildConfig(): RVCMSConfig {
  return {
    db: resolveDatabase(),
    storage: resolveStorage(),
    email: resolveEmail(),
    plugins: [
      seoFieldsPlugin({ collections: ["posts", "pages"] }),
      readingTimePlugin({ collections: ["posts"], wordsPerMinute: 200 }),
      aiAssistantPlugin(),
    ],
    localization: {
      locales: [
        { code: "en", label: "English" },
        { code: "id", label: "Bahasa Indonesia" },
      ],
      defaultLocale: "en",
      fallback: true,
    },
    collections: [
      {
        slug: "categories",
        label: "Category",
        pluralLabel: "Categories",
        description: "Organize articles and guides by topic.",
        drafts: false,
        admin: {
          listColumns: ["name", "slug", "updatedAt"],
          useAsTitle: "name",
          defaultSort: "name",
        },
        access: {
          read: () => true,
          create: ({ req }) =>
            req.user?.role === "admin" || req.user?.role === "editor",
          update: ({ req }) =>
            req.user?.role === "admin" || req.user?.role === "editor",
          delete: ({ req }) => req.user?.role === "admin",
        },
        fields: [
          field.text("name", { required: true, localized: true }),
          field.slug("slug", { from: "name", required: true, unique: true }),
          field.textarea("description"),
        ],
      },
      {
        slug: "posts",
        label: "Post",
        pluralLabel: "Posts",
        description: "Editorial articles written with TipTap rich text.",
        drafts: true,
        softDelete: true,
        versions: { maxPerDoc: 25 },
        admin: {
          listColumns: ["title", "slug", "featured", "updatedAt"],
          useAsTitle: "title",
          previewPath: "/posts/:slug",
          defaultSort: "-createdAt",
        },
        access: {
          read: ({ req }) => {
            if (req.user) return true;
            return { status: { equals: "published" } };
          },
          create: ({ req }) =>
            req.user?.role === "admin" || req.user?.role === "editor",
          update: ({ req }) =>
            req.user?.role === "admin" || req.user?.role === "editor",
          delete: ({ req }) => req.user?.role === "admin",
        },
        hooks: createRevalidateHooks({
          paths: ["/"],
          tags: ["posts"],
          onlyPublished: true,
        }),
        fields: [
          field.text("title", {
            required: true,
            localized: true,
            admin: { placeholder: "Enter an engaging headline..." },
          }),
          field.slug("slug", { from: "title", required: true, unique: true }),
          field.textarea("excerpt", {
            rows: 3,
            localized: true,
            description: "Short summary shown in listings and previews.",
          }),
          field.richtext("content", { format: "tiptap-json", localized: true }),
          field.media("coverImage", {
            admin: { position: "sidebar" },
          }),
          field.relation("category", {
            relationTo: "categories",
            admin: { position: "sidebar" },
          }),
          field.boolean("featured", {
            defaultValue: false,
            admin: { position: "sidebar" },
          }),
          field.date("publishedAt", {
            includeTime: true,
            admin: { position: "sidebar" },
          }),
        ],
      },
    ],
    globals: [
      {
        slug: "site_settings",
        label: "Site Settings",
        description: "Global title, tagline, and announcement banner.",
        access: {
          read: () => true,
          update: ({ req }) => req.user?.role === "admin",
        },
        hooks: {
          ...createGlobalRevalidateHooks({
            paths: ["/"],
            tags: ["site_settings"],
          }),
          beforeChange: [
            ({ data }) => {
              if (typeof data.homePageSlug === "string") {
                return {
                  ...data,
                  homePageSlug: data.homePageSlug.trim().toLowerCase(),
                };
              }
              return data;
            },
          ],
        },
        fields: [
          field.text("siteName", {
            required: true,
            defaultValue: "rvcms Studio",
          }),
          field.textarea("tagline", {
            rows: 2,
            localized: true,
            defaultValue:
              "Database-agnostic, S3-ready headless CMS built with Next.js, Ant Design, and Tailwind CSS.",
          }),
          field.boolean("showBanner", { defaultValue: false }),
          field.text("bannerText", {
            localized: true,
            admin: { placeholder: "Optional site announcement..." },
          }),
          field.text("homePageSlug", {
            defaultValue: "home",
            description:
              'Slug of a published Page used as the custom homepage at "/".',
            admin: { placeholder: "home" },
          }),
          field.text("primaryColor", {
            defaultValue: "#0f766e",
            description:
              "Accent color (hex) for buttons, badges, and links on public pages.",
            admin: { component: "color", placeholder: "#0f766e" },
          }),
          field.text("backgroundColor", {
            defaultValue: "#f6f1e9",
            description: "Page background color (hex) for public pages.",
            admin: { component: "color", placeholder: "#f6f1e9" },
          }),
          field.text("headerCtaLabel", {
            defaultValue: "Get Started",
            description:
              "Optional primary CTA button label in the built-in site header.",
            admin: { placeholder: "Get Started" },
          }),
          field.text("headerCtaUrl", {
            defaultValue: "/admin",
            description:
              "Destination URL for the header CTA button (leave blank to hide).",
            admin: { placeholder: "/admin or /#contact" },
          }),
          field.text("footerText", {
            localized: true,
            defaultValue:
              "Built with rvcms — database-agnostic headless CMS for Next.js.",
            description:
              "Short attribution or legal note displayed in the built-in footer.",
          }),
          field.media("siteLogo", {
            description:
              "Optional brand logo shown in the site header and footer.",
          }),
          field.media("favicon", {
            description: "Optional custom favicon for browser tabs.",
          }),
          field.select("fontPairing", {
            defaultValue: "editorial",
            options: [
              {
                label: "Editorial Serif (Instrument Serif + Jakarta)",
                value: "editorial",
              },
              {
                label: "Modern Geometric (Plus Jakarta Sans)",
                value: "modern",
              },
              {
                label: "Clean Technical (Jakarta + JetBrains Mono)",
                value: "technical",
              },
            ],
            description: "Typography style applied across public pages.",
          }),
          field.boolean("allowDarkMode", {
            defaultValue: true,
            description:
              "Show a Light / Dark theme toggle in the public site header.",
          }),
        ],
      },
    ],
    admin: {
      basePath: "/admin",
      branding: {
        title: "rvcms",
      },
      theme: {
        defaultTheme: "light",
        allowUserSwitch: true,
        presets: {
          light: {
            label: "Studio Light",
            algorithms: ["light"],
            token: {
              colorPrimary: "#0f766e",
              colorBgLayout: "#f4f6f5",
              colorBgContainer: "#ffffff",
              borderRadius: 8,
            },
          },
          dark: {
            label: "Obsidian Dark",
            algorithms: ["dark"],
            token: {
              colorPrimary: "#2dd4bf",
              colorBgLayout: "#0b0e11",
              colorBgContainer: "#12161c",
              colorBgElevated: "#181d25",
              borderRadius: 8,
            },
          },
          compact: {
            label: "Studio Compact",
            algorithms: ["light", "compact"],
            token: {
              colorPrimary: "#0f766e",
              borderRadius: 6,
            },
          },
          editorial: {
            label: "Warm Paper",
            algorithms: ["light"],
            token: {
              colorPrimary: "#c2410c",
              colorBgLayout: "#f6f1e9",
              colorBgContainer: "#fdfaf5",
              colorBgElevated: "#fdfaf5",
              colorBorder: "#e2d9cb",
              colorBorderSecondary: "#ebe4d8",
              borderRadius: 6,
            },
          },
        },
      },
    },
  };
}

export const getCMS = createLocalCMS(buildConfig);
