'use client';

import {
  ArrowRightOutlined,
  BarChartOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloudOutlined,
  DatabaseOutlined,
  ExportOutlined,
  FileTextOutlined,
  HistoryOutlined,
  MailOutlined,
  PictureOutlined,
  PlusOutlined,
  ReloadOutlined,
  RocketOutlined,
  SendOutlined,
  SkinOutlined,
} from '@ant-design/icons';
import type {
  AnalyticsSummary,
  BaseDocument,
  UserPermissionsMap,
} from '@rvcms/core';
import {
  App,
  Button,
  Card,
  Empty,
  Progress,
  Segmented,
  Space,
  Statistic,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import { useCallback, useEffect, useState } from 'react';
import { StarterWizardModal } from '../components/starter-wizard-modal.js';
import {
  localizeCollectionLabel,
  useAdminUiPrefs,
} from '../lib/admin-ui-prefs.js';
import type { AdminSchemaResponse, RVCMSApiClient } from '../lib/api-client.js';
import { findBlocksField } from '../lib/starter-presets.js';
import { useRVCMSTheme } from '../theme/theme-provider.js';

export interface DashboardViewProps {
  api: RVCMSApiClient;
  schema: AdminSchemaResponse;
  permissions?: UserPermissionsMap;
  onNavigate: (path: string) => void;
}

interface CollectionStats {
  total: number;
  published?: number;
  draft?: number;
}

interface DraftSummaryItem {
  collectionSlug: string;
  collectionLabel: string;
  id: string;
  title: string;
  scheduledPublishAt: string | null;
  updatedAt: string;
}

const ACTION_COLORS: Record<string, string> = {
  create: 'green',
  update: 'blue',
  publish: 'cyan',
  delete: 'red',
  restore: 'gold',
  restore_revision: 'gold',
  import: 'cyan',
  login: 'purple',
  setup: 'geekblue',
  password_reset: 'orange',
  password_change: 'orange',
  global_update: 'blue',
  theme_change: 'magenta',
  api_key_create: 'green',
  api_key_revoke: 'red',
};

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getDocTitle(doc: BaseDocument, useAsTitle?: string): string {
  const raw =
    (useAsTitle ? doc[useAsTitle] : undefined) ??
    doc.title ??
    doc.name ??
    doc.slug ??
    doc.id;
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const first = Object.values(raw).find((v) => typeof v === 'string' && v);
    if (first) return String(first);
  }
  return String(raw ?? doc.id);
}

export function DashboardView({
  api,
  schema,
  permissions,
  onNavigate,
}: DashboardViewProps) {
  const { message } = App.useApp();
  const { preset } = useRVCMSTheme();
  const { isDeveloperMode, locale, t } = useAdminUiPrefs();
  const [colStats, setColStats] = useState<Record<string, CollectionStats>>({});
  const [mediaStats, setMediaStats] = useState<{ count: number; bytes: number }>({
    count: 0,
    bytes: 0,
  });
  const [draftsQueue, setDraftsQueue] = useState<DraftSummaryItem[]>([]);
  const [recentActivity, setRecentActivity] = useState<BaseDocument[]>([]);
  const [analyticsDays, setAnalyticsDays] = useState<7 | 14 | 30>(14);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [publishingDue, setPublishingDue] = useState(false);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [siteIdentityReady, setSiteIdentityReady] = useState(false);
  const [siteThemeCustomized, setSiteThemeCustomized] = useState(false);
  const [starterOpen, setStarterOpen] = useState(false);
  const [existingHomePageId, setExistingHomePageId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setOnboardingDismissed(
        localStorage.getItem('rvcms-onboarding-dismissed') === '1',
      );
    } catch {
      // Ignore storage errors
    }
  }, []);

  const setGuideDismissed = (dismissed: boolean) => {
    setOnboardingDismissed(dismissed);
    if (typeof window !== 'undefined') {
      try {
        if (dismissed) {
          localStorage.setItem('rvcms-onboarding-dismissed', '1');
        } else {
          localStorage.removeItem('rvcms-onboarding-dismissed');
        }
      } catch {
        // Ignore storage errors
      }
    }
  };

  const visibleCollections = schema.collections.filter(
    (c) =>
      !c.admin?.hidden &&
      !c.system &&
      (permissions?.collections[c.slug]?.read ?? true),
  );
  const canViewActivity = Boolean(permissions?.system?.activity);
  const canViewEmail = Boolean(permissions?.system?.email);
  const userCollectionSlugs = new Set(
    schema.collections.filter((c) => !c.system).map((c) => c.slug),
  );

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const statsEntries = await Promise.all(
        visibleCollections.map(async (col) => {
          try {
            if (col.drafts) {
              const [allRes, pubRes, draftRes] = await Promise.all([
                api.listDocs(col.slug, { limit: 1 }),
                api.listDocs(col.slug, { limit: 1, status: 'published' }),
                api.listDocs(col.slug, {
                  limit: 6,
                  status: 'draft',
                  sort: '-updatedAt',
                }),
              ]);
              return {
                slug: col.slug,
                stats: {
                  total: allRes.totalDocs,
                  published: pubRes.totalDocs,
                  draft: draftRes.totalDocs,
                },
                drafts: draftRes.docs.map((doc) => ({
                  collectionSlug: col.slug,
                  collectionLabel: col.label ?? col.slug,
                  id: doc.id,
                  title: getDocTitle(doc, col.admin?.useAsTitle),
                  scheduledPublishAt:
                    typeof doc.scheduledPublishAt === 'string' &&
                    doc.scheduledPublishAt
                      ? doc.scheduledPublishAt
                      : null,
                  updatedAt: doc.updatedAt,
                })),
              };
            }
            const allRes = await api.listDocs(col.slug, { limit: 1 });
            return {
              slug: col.slug,
              stats: { total: allRes.totalDocs },
              drafts: [] as DraftSummaryItem[],
            };
          } catch {
            return {
              slug: col.slug,
              stats: { total: 0 },
              drafts: [] as DraftSummaryItem[],
            };
          }
        }),
      );

      const nextStats: Record<string, CollectionStats> = {};
      const allDrafts: DraftSummaryItem[] = [];
      for (const entry of statsEntries) {
        nextStats[entry.slug] = entry.stats;
        allDrafts.push(...entry.drafts);
      }
      allDrafts.sort((a, b) => {
        if (a.scheduledPublishAt && !b.scheduledPublishAt) return -1;
        if (!a.scheduledPublishAt && b.scheduledPublishAt) return 1;
        if (a.scheduledPublishAt && b.scheduledPublishAt) {
          return Date.parse(a.scheduledPublishAt) - Date.parse(b.scheduledPublishAt);
        }
        return Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      });
      setColStats(nextStats);
      setDraftsQueue(allDrafts.slice(0, 6));

      const mediaPromise = api
        .listDocs('media', { limit: 100 })
        .then((res) => {
          const bytes = res.docs.reduce(
            (sum, doc) => sum + Number(doc.size ?? 0),
            0,
          );
          setMediaStats({ count: res.totalDocs, bytes });
        })
        .catch(() => {
          setMediaStats({ count: 0, bytes: 0 });
        });

      const activityPromise = canViewActivity
        ? api
            .listActivity({ limit: 8, sort: '-createdAt' })
            .then((res) => setRecentActivity(res.docs))
            .catch(() => setRecentActivity([]))
        : Promise.resolve();

      const analyticsPromise = api
        .getAnalyticsSummary(analyticsDays)
        .then((res) => setAnalytics(res))
        .catch(() => setAnalytics(null));

      const identityGlobal = schema.globals.find((g) => g.slug === 'site_settings') ?? schema.globals[0];
      const identityPromise = identityGlobal
        ? api
            .getGlobal(identityGlobal.slug)
            .then((data) => {
              const name = String(data.siteName ?? data.title ?? '').trim();
              setSiteIdentityReady(Boolean(name));
            })
            .catch(() => setSiteIdentityReady(false))
        : Promise.resolve();

      const themePromise = api
        .getSiteThemes()
        .then((res) => {
          const hasCustom = Object.values(res.customizationsByTheme ?? {}).some(
            (c) => c && Object.keys(c).length > 0,
          );
          setSiteThemeCustomized(
            hasCustom || res.activeThemeId !== 'editorial-paper',
          );
        })
        .catch(() => setSiteThemeCustomized(false));

      const pagesCol = schema.collections.find((c) => c.slug === 'pages');
      const homePromise = pagesCol
        ? api
            .listDocs(pagesCol.slug, {
              limit: 1,
              where: { slug: { equals: 'home' } },
            })
            .then((res) => setExistingHomePageId(res.docs[0]?.id ?? null))
            .catch(() => setExistingHomePageId(null))
        : Promise.resolve();

      await Promise.all([
        mediaPromise,
        activityPromise,
        analyticsPromise,
        identityPromise,
        themePromise,
        homePromise,
      ]);
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, analyticsDays, canViewActivity, schema.collections.length]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const dueCount = draftsQueue.filter(
    (d) => d.scheduledPublishAt && Date.parse(d.scheduledPublishAt) <= Date.now(),
  ).length;

  const handlePublishDue = async () => {
    setPublishingDue(true);
    try {
      const res = await api.publishDueScheduled();
      message.success(
        res.published.length > 0
          ? `Published ${res.published.length} scheduled item(s)`
          : 'No scheduled items are due yet',
      );
      void loadDashboard();
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : 'Failed to publish scheduled items',
      );
    } finally {
      setPublishingDue(false);
    }
  };

  const creatableCollections = visibleCollections.filter(
    (c) => permissions?.collections[c.slug]?.create !== false,
  );

  const primaryPageCol =
    visibleCollections.find((c) => c.slug === 'pages') ??
    creatableCollections[0] ??
    visibleCollections[0];
  const primaryPageStat = primaryPageCol ? colStats[primaryPageCol.slug] : undefined;
  const hasPublishedPage = Boolean(
    primaryPageCol?.drafts
      ? (primaryPageStat?.published ?? 0) > 0
      : (primaryPageStat?.total ?? 0) > 0,
  );
  const pagesCollection = schema.collections.find((c) => c.slug === 'pages');
  const canUseStarter = Boolean(
    pagesCollection &&
      findBlocksField(pagesCollection) &&
      (permissions?.collections[pagesCollection.slug]?.create ?? true),
  );
  const settingsGlobal =
    schema.globals.find((g) => g.slug === 'site_settings') ?? schema.globals[0];

  const onboardingSteps = [
    {
      key: 'identity',
      done: siteIdentityReady,
      title: t.step1Title,
      description: t.step1Desc,
      cta: t.step1Cta,
      onClick: () =>
        onNavigate(settingsGlobal ? `/globals/${settingsGlobal.slug}` : '/themes'),
    },
    {
      key: 'theme',
      done: siteThemeCustomized,
      title: t.step2Title,
      description: t.step2Desc,
      cta: t.step2Cta,
      onClick: () => onNavigate('/themes'),
    },
    {
      key: 'page',
      done: hasPublishedPage,
      title: t.step3Title,
      description: t.step3Desc,
      cta: t.step3Cta,
      onClick: () => {
        if (!primaryPageCol) {
          onNavigate('/');
          return;
        }
        if ((primaryPageStat?.total ?? 0) === 0) {
          onNavigate(`/collections/${primaryPageCol.slug}/new`);
        } else {
          onNavigate(`/collections/${primaryPageCol.slug}`);
        }
      },
    },
    {
      key: 'media',
      done: mediaStats.count > 0,
      title: t.step4Title,
      description: t.step4Desc,
      cta: t.step4Cta,
      onClick: () => onNavigate('/media'),
    },
  ];
  const completedSteps = onboardingSteps.filter((s) => s.done).length;
  const progressPct = Math.round((completedSteps / onboardingSteps.length) * 100);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Typography.Title level={3} className="!mb-1 !tracking-tight">
            {t.overviewTitle}
          </Typography.Title>
          <Typography.Text type="secondary">
            {t.overviewSubtitle}
          </Typography.Text>
        </div>
        <Space wrap>
          {canUseStarter && (
            <Button
              icon={<RocketOutlined />}
              onClick={() => setStarterOpen(true)}
            >
              {t.starterButton}
            </Button>
          )}
          {onboardingDismissed && (
            <Button
              icon={<RocketOutlined />}
              onClick={() => setGuideDismissed(false)}
            >
              {t.onboardingShowGuide}
            </Button>
          )}
          <Button
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => void loadDashboard()}
          >
            {t.refresh}
          </Button>
          {creatableCollections.slice(0, 2).map((col, idx) => (
            <Button
              key={col.slug}
              type={idx === 0 ? 'primary' : 'default'}
              icon={<PlusOutlined />}
              onClick={() => onNavigate(`/collections/${col.slug}/new`)}
            >
              {t.newPrefix}{' '}
              {localizeCollectionLabel(
                col.slug,
                col.label ?? col.slug,
                locale,
                true,
              )}
            </Button>
          ))}
        </Space>
      </div>

      {/* Zero Blank Screen Business Starter Banner */}
      {canUseStarter && !hasPublishedPage && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/30 bg-primary/5 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <RocketOutlined className="text-primary" />
              <span>{t.starterBannerTitle}</span>
            </div>
            <p className="m-0 text-xs text-foreground/70">
              {t.starterBannerDesc}
            </p>
          </div>
          <Button
            type="primary"
            icon={<RocketOutlined />}
            onClick={() => setStarterOpen(true)}
          >
            {t.starterBannerCta}
          </Button>
        </div>
      )}

      {/* 4-Step Non-Technical Quick Start Checklist */}
      {!onboardingDismissed && (
        <Card
          className="border-border"
          title={
            <Space size={8}>
              <RocketOutlined className="text-primary" />
              <span>{t.onboardingTitle}</span>
              <Tag
                color={completedSteps === onboardingSteps.length ? 'success' : 'processing'}
                className="m-0 font-mono text-[11px]"
              >
                {completedSteps}/{onboardingSteps.length} {t.onboardingProgress}
              </Tag>
            </Space>
          }
          extra={
            <Space size={8}>
              <Button
                size="small"
                icon={<ExportOutlined />}
                href="/"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t.openLiveSite}
              </Button>
              <Button
                size="small"
                type="text"
                onClick={() => setGuideDismissed(true)}
              >
                {t.onboardingDismiss}
              </Button>
            </Space>
          }
        >
          <div className="mb-4 flex flex-col gap-2">
            <Typography.Text type="secondary" className="text-sm">
              {completedSteps === onboardingSteps.length
                ? t.onboardingDoneSubtitle
                : t.onboardingSubtitle}
            </Typography.Text>
            <Progress percent={progressPct} showInfo={false} size="small" />
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {onboardingSteps.map((step, idx) => (
              <div
                key={step.key}
                className={`flex flex-col justify-between rounded-xl border p-4 transition-colors ${
                  step.done
                    ? 'border-emerald-500/35 bg-emerald-500/5'
                    : 'border-border bg-canvas/50'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-foreground/50">
                      0{idx + 1}
                    </span>
                    {step.done ? (
                      <Tag
                        color="success"
                        icon={<CheckCircleFilled />}
                        className="m-0 text-[10px]"
                      >
                        {t.stepDone}
                      </Tag>
                    ) : null}
                  </div>
                  <div className="mt-2 text-sm font-semibold text-foreground">
                    {step.title}
                  </div>
                  <p className="mt-1 mb-0 text-xs text-foreground/65">
                    {step.description}
                  </p>
                </div>
                <Button
                  size="small"
                  type={step.done ? 'default' : 'primary'}
                  className="mt-4 self-start"
                  onClick={step.onClick}
                >
                  {step.cta} →
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {visibleCollections.map((col) => {
          const stat = colStats[col.slug];
          return (
            <Card
              key={col.slug}
              hoverable
              onClick={() => onNavigate(`/collections/${col.slug}`)}
              className="border-border"
            >
              <Statistic
                title={localizeCollectionLabel(
                  col.slug,
                  col.pluralLabel ?? col.label ?? col.slug,
                  locale,
                  false,
                )}
                value={stat?.total ?? 0}
                prefix={<FileTextOutlined className="text-primary" />}
              />
              {col.drafts && stat && (
                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Tag color="success" className="m-0 text-[11px]">
                    {stat.published ?? 0} {t.published}
                  </Tag>
                  <Tag color="default" className="m-0 text-[11px]">
                    {stat.draft ?? 0} {t.draft}
                  </Tag>
                </div>
              )}
            </Card>
          );
        })}

        <Card
          hoverable
          onClick={() => onNavigate('/media')}
          className="border-border"
        >
          <Statistic
            title={t.mediaLibrary}
            value={mediaStats.count}
            prefix={<PictureOutlined className="text-primary" />}
          />
          <div className="mt-3 font-mono text-[11px] text-foreground/55">
            {formatBytes(mediaStats.bytes)} {t.stored}
          </div>
        </Card>
      </div>

      {/* Privacy-First Site Analytics */}
      {analytics && (
        <Card
          className="border-border"
          title={
            <Space size={8}>
              <BarChartOutlined className="text-primary" />
              <span>{t.analyticsTitle}</span>
              <Tag className="m-0 font-mono text-[10px]">{t.cookieless}</Tag>
            </Space>
          }
          extra={
            <Segmented
              size="small"
              value={analyticsDays}
              onChange={(val) => setAnalyticsDays(Number(val) as 7 | 14 | 30)}
              options={[
                { label: '7d', value: 7 },
                { label: '14d', value: 14 },
                { label: '30d', value: 30 },
              ]}
            />
          }
        >
          <div className="space-y-6">
            {/* Compact Metrics Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-border/70 bg-canvas/50 p-3">
                <div className="text-[11px] uppercase tracking-wider text-foreground/55">
                  {t.pageviews}
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
                  {analytics.totalPageviews.toLocaleString()}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-canvas/50 p-3">
                <div className="text-[11px] uppercase tracking-wider text-foreground/55">
                  {t.formSubmits}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">
                    {analytics.totalFormSubmits.toLocaleString()}
                  </span>
                  <Tag color="success" className="m-0 font-mono text-[10px]">
                    {analytics.conversionRate}%
                  </Tag>
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-canvas/50 p-3">
                <div className="text-[11px] uppercase tracking-wider text-foreground/55">
                  {t.activePages}
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold tabular-nums text-foreground">
                  {analytics.uniquePaths}
                </div>
              </div>
              <div className="rounded-lg border border-border/70 bg-canvas/50 p-3">
                <div className="text-[11px] uppercase tracking-wider text-foreground/55">
                  {t.topLocale}
                </div>
                <div className="mt-1 font-mono text-2xl font-semibold uppercase text-primary">
                  {analytics.locales[0]?.locale ?? '—'}
                </div>
              </div>
            </div>

            {/* Daily Trend Bar Chart */}
            {(() => {
              const maxViews = Math.max(
                1,
                ...analytics.daily.map((d) => d.pageviews),
              );
              return (
                <div>
                  <div className="mb-2 flex items-center justify-between text-[11px] text-foreground/55">
                    <span>
                      {t.dailyPageviews} ({analytics.days}d)
                    </span>
                    <span className="font-mono">
                      {t.peakPerDay}: {maxViews}/d
                    </span>
                  </div>
                  <div className="flex h-36 items-end gap-1 rounded-xl border border-border/70 bg-canvas/40 px-3 pb-2 pt-4">
                    {analytics.daily.map((point) => {
                      const heightPct =
                        point.pageviews > 0
                          ? Math.max(8, Math.round((point.pageviews / maxViews) * 100))
                          : 2;
                      return (
                        <Tooltip
                          key={point.day}
                          title={`${point.day} · ${point.pageviews} view(s) · ${point.formSubmits} form(s)`}
                        >
                          <div className="group flex h-full flex-1 flex-col items-center justify-end gap-1">
                            {point.formSubmits > 0 && (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
                            )}
                            <div
                              className={`w-full rounded-t transition ${
                                point.pageviews > 0
                                  ? 'bg-primary/75 group-hover:bg-primary'
                                  : 'bg-border/60'
                              }`}
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                        </Tooltip>
                      );
                    })}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-foreground/45">
                    <span>{analytics.daily[0]?.day}</span>
                    <span>
                      {analytics.daily[analytics.daily.length - 1]?.day}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Breakdowns */}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              <div>
                <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-foreground/60">
                  {t.topPages}
                </div>
                {analytics.topPages.length === 0 ? (
                  <div className="text-xs text-foreground/45">{t.noVisitsYet}</div>
                ) : (
                  <div className="space-y-2">
                    {analytics.topPages.slice(0, 5).map((item) => {
                      const topMax = analytics.topPages[0]?.views ?? 1;
                      const pct = Math.max(
                        6,
                        Math.round((item.views / topMax) * 100),
                      );
                      return (
                        <div key={item.path} className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="truncate font-mono text-foreground">
                              {item.path}
                            </span>
                            <span className="shrink-0 font-mono tabular-nums text-foreground/60">
                              {item.views}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/50">
                            <div
                              className="h-full rounded-full bg-primary/80"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-foreground/60">
                  {t.topReferrers}
                </div>
                {analytics.topReferrers.length === 0 ? (
                  <div className="text-xs text-foreground/45">{t.noReferrersYet}</div>
                ) : (
                  <div className="space-y-1.5">
                    {analytics.topReferrers.slice(0, 5).map((item) => (
                      <div
                        key={item.referrer}
                        className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-canvas/40 px-2.5 py-1.5 text-xs"
                      >
                        <span className="truncate font-mono text-foreground">
                          {item.referrer}
                        </span>
                        <span className="shrink-0 font-mono tabular-nums text-foreground/60">
                          {item.views}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-foreground/60">
                    {t.locales}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {analytics.locales.length === 0 ? (
                      <span className="text-xs text-foreground/45">—</span>
                    ) : (
                      analytics.locales.map((item) => (
                        <Tag key={item.locale} color="processing" className="m-0 font-mono text-[11px] uppercase">
                          {item.locale}: {item.views}
                        </Tag>
                      ))
                    )}
                  </div>
                </div>
                <div>
                  <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-foreground/60">
                    {t.devices}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {analytics.devices.length === 0 ? (
                      <span className="text-xs text-foreground/45">—</span>
                    ) : (
                      analytics.devices.map((item) => (
                        <Tag key={item.device} className="m-0 font-mono text-[11px] capitalize">
                          {item.device}: {item.views}
                        </Tag>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Actionable 2-Column Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card
          className={`border-border ${canViewActivity ? 'lg:col-span-7' : 'lg:col-span-12'}`}
          title={
            <Space size={8}>
              <ClockCircleOutlined className="text-primary" />
              <span>{t.draftsQueueTitle}</span>
            </Space>
          }
          extra={
            dueCount > 0 ? (
              <Button
                size="small"
                type="primary"
                icon={<SendOutlined />}
                loading={publishingDue}
                onClick={() => void handlePublishDue()}
              >
                {t.publishDue} ({dueCount})
              </Button>
            ) : null
          }
        >
          {draftsQueue.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={t.noDrafts}
            />
          ) : (
            <div className="divide-y divide-border/70">
              {draftsQueue.map((item) => {
                const isDue = Boolean(
                  item.scheduledPublishAt &&
                    Date.parse(item.scheduledPublishAt) <= Date.now(),
                );
                return (
                  <div
                    key={`${item.collectionSlug}:${item.id}`}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            `/collections/${item.collectionSlug}/${item.id}`,
                          )
                        }
                        className="block max-w-full truncate text-left text-sm font-medium text-foreground transition hover:text-primary"
                      >
                        {item.title}
                      </button>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-foreground/55">
                        <Tag className="m-0 text-[10px]">
                          {item.collectionLabel}
                        </Tag>
                        {item.scheduledPublishAt ? (
                          <Tag
                            color={isDue ? 'warning' : 'processing'}
                            className="m-0 text-[10px]"
                          >
                            {isDue ? `${t.dueNowPrefix}: ` : `${t.scheduledPrefix}: `}
                            {new Date(item.scheduledPublishAt).toLocaleString()}
                          </Tag>
                        ) : (
                          <span>
                            {t.updatedPrefix}{' '}
                            {new Date(item.updatedAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      size="small"
                      type="text"
                      icon={<ArrowRightOutlined />}
                      onClick={() =>
                        onNavigate(
                          `/collections/${item.collectionSlug}/${item.id}`,
                        )
                      }
                    >
                      {t.edit}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {canViewActivity && (
          <Card
            className="border-border lg:col-span-5"
            title={
              <Space size={8}>
                <HistoryOutlined className="text-primary" />
                <span>{t.recentActivityTitle}</span>
              </Space>
            }
            extra={
              <button
                type="button"
                onClick={() => onNavigate('/activity')}
                className="text-xs font-medium text-primary hover:underline"
              >
                {t.viewAll}
              </button>
            }
          >
            {recentActivity.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={t.noActivity}
              />
            ) : (
              <div className="divide-y divide-border/70">
                {recentActivity.map((ev) => {
                  const action = String(ev.action ?? '');
                  const resource = String(ev.resource ?? '');
                  const resourceId =
                    typeof ev.resourceId === 'string' ? ev.resourceId : null;
                  const canLink =
                    resourceId &&
                    userCollectionSlugs.has(resource) &&
                    action !== 'delete';
                  return (
                    <div
                      key={ev.id}
                      className="flex items-start justify-between gap-2 py-2.5 first:pt-0 last:pb-0 text-xs"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Tag
                            color={ACTION_COLORS[action] ?? 'default'}
                            className="m-0 font-mono text-[10px]"
                          >
                            {action}
                          </Tag>
                          <span className="font-medium text-foreground">
                            {resource}
                          </span>
                          {canLink && (
                            <button
                              type="button"
                              onClick={() =>
                                onNavigate(
                                  `/collections/${resource}/${resourceId}`,
                                )
                              }
                              className="font-mono text-[10px] text-primary hover:underline"
                            >
                              {resourceId.slice(0, 6)}…
                            </button>
                          )}
                        </div>
                        <div className="truncate text-[11px] text-foreground/55">
                          {typeof ev.actorEmail === 'string'
                            ? ev.actorEmail
                            : 'system'}
                        </div>
                      </div>
                      <span className="shrink-0 whitespace-nowrap font-mono text-[10px] text-foreground/45">
                        {new Date(ev.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        )}
      </div>

      {/* Infrastructure Strip (Developer Mode only) */}
      {isDeveloperMode && (
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-border">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <DatabaseOutlined className="text-lg" />
            </div>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-foreground/50">
                Database Adapter
              </div>
              <div className="mt-0.5 text-base font-semibold capitalize">
                {schema.db.name}
              </div>
              <Tag className="mt-2 font-mono text-[11px]">
                dialect: {schema.db.dialect}
              </Tag>
            </div>
          </div>
        </Card>

        <Card className="border-border">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <CloudOutlined className="text-lg" />
            </div>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-foreground/50">
                Storage Adapter
              </div>
              <div className="mt-0.5 text-base font-semibold capitalize">
                {schema.storage?.name ?? 'Not configured'}
              </div>
              {schema.storage && (
                <Tag
                  color={
                    schema.storage.supportsPresignedUpload
                      ? 'success'
                      : 'default'
                  }
                  className="mt-2 text-[11px]"
                >
                  {schema.storage.supportsPresignedUpload
                    ? 'Presigned S3 Uploads'
                    : 'Local Stream Uploads'}
                </Tag>
              )}
            </div>
          </div>
        </Card>

        <Card
          hoverable={canViewEmail}
          onClick={canViewEmail ? () => onNavigate('/email') : undefined}
          className="border-border"
        >
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <MailOutlined className="text-lg" />
            </div>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-foreground/50">
                Email Adapter
              </div>
              <div className="mt-0.5 text-base font-semibold capitalize">
                {schema.email?.name ?? 'Not configured'}
              </div>
              {schema.email && (
                <Tag
                  color={
                    schema.email.provider === 'smtp' ? 'success' : 'default'
                  }
                  className="mt-2 text-[11px] uppercase"
                >
                  {schema.email.provider}
                </Tag>
              )}
            </div>
          </div>
        </Card>

        <Card className="border-border">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <SkinOutlined className="text-lg" />
            </div>
            <div className="min-w-0">
              <div className="text-xs uppercase tracking-wider text-foreground/50">
                Active Theme Preset
              </div>
              <div className="mt-0.5 text-base font-semibold">
                {preset.label}
              </div>
              <Space size={4} className="mt-2">
                {preset.algorithms.map((alg) => (
                  <Tag key={alg} className="text-[11px] capitalize">
                    {alg}
                  </Tag>
                ))}
              </Space>
            </div>
          </div>
        </Card>
      </div>
      )}

      {canUseStarter && (
        <StarterWizardModal
          open={starterOpen}
          onClose={() => setStarterOpen(false)}
          api={api}
          schema={schema}
          permissions={permissions}
          hasExistingHomePage={Boolean(existingHomePageId)}
          existingHomePageId={existingHomePageId}
          onApplied={({ pageId, collectionSlug }) => {
            void loadDashboard();
            onNavigate(`/collections/${collectionSlug}/${pageId}`);
          }}
        />
      )}
    </div>
  );
}
