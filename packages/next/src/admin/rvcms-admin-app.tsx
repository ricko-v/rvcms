'use client';

import type { AuthUser, ResolvedMenu, UserPermissionsMap } from '@rvcms/core';
import { App, Result, Spin } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AdminShell } from './components/admin-shell.js';
import type { CustomFieldRegistry } from './components/field-renderer.js';
import { AdminUiPrefsProvider } from './lib/admin-ui-prefs.js';
import {
  RVCMSApiClient,
  type AdminSchemaResponse,
} from './lib/api-client.js';
import {
  RVCMSThemeProvider,
  type UpdateAppearanceInput,
} from './theme/theme-provider.js';
import { ActivityView } from './views/activity-view.js';
import { ApiDocsView } from './views/api-docs-view.js';
import { ApiKeysView } from './views/api-keys-view.js';
import { AuthView } from './views/auth-view.js';
import { CollectionListView } from './views/collection-list-view.js';
import { ContentTypesView } from './views/content-types-view.js';
import { DashboardView } from './views/dashboard-view.js';
import { DocumentEditorView } from './views/document-editor-view.js';
import { EmailSettingsView } from './views/email-settings-view.js';
import { FormsView } from './views/forms-view.js';
import { GlobalEditorView } from './views/global-editor-view.js';
import { MediaLibraryView } from './views/media-library-view.js';
import { MenusView } from './views/menus-view.js';
import { RedirectsView } from './views/redirects-view.js';
import { RolesView } from './views/roles-view.js';
import { SystemView } from './views/system-view.js';
import { ThemesView } from './views/themes-view.js';
import { UsersView } from './views/users-view.js';
import { WebhooksView } from './views/webhooks-view.js';

export interface RVCMSAdminAppProps {
  apiBasePath?: string;
  basePath?: string;
  initialTheme?: string;
  customFields?: CustomFieldRegistry;
}

function stripBasePath(pathname: string, basePath: string): string {
  const normalizedBase = basePath.replace(/\/+$/, '');
  if (!pathname.startsWith(normalizedBase)) return '/';
  const rest = pathname.slice(normalizedBase.length);
  return rest.startsWith('/') ? rest : `/${rest}`;
}

function AdminAppInner({
  api,
  basePath,
  schema,
  needsSetup,
  user,
  permissions,
  customFields,
  onAuthChange,
  onSetupComplete,
  onRefreshSchema,
}: {
  api: RVCMSApiClient;
  basePath: string;
  schema: AdminSchemaResponse;
  needsSetup: boolean;
  user: AuthUser | null;
  permissions?: UserPermissionsMap;
  customFields?: CustomFieldRegistry;
  onAuthChange: (u: AuthUser | null, p?: UserPermissionsMap) => void;
  onSetupComplete: () => void;
  onRefreshSchema: () => Promise<void>;
}) {
  const { message } = App.useApp();
  const [adminMenu, setAdminMenu] = useState<ResolvedMenu | null>(null);
  const [routePath, setRoutePath] = useState<string>(() => {
    if (typeof window === 'undefined') return '/';
    return stripBasePath(window.location.pathname, basePath);
  });
  const [resetToken, setResetToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    if (stripBasePath(window.location.pathname, basePath) === '/reset-password') {
      return new URLSearchParams(window.location.search).get('token');
    }
    return null;
  });

  const refreshAdminMenu = useCallback(() => {
    if (!user) {
      setAdminMenu(null);
      return;
    }
    void api
      .resolveMenus({ location: 'admin' })
      .then((res) => setAdminMenu(res.menus[0] ?? null))
      .catch(() => setAdminMenu(null));
  }, [api, user]);

  useEffect(() => {
    refreshAdminMenu();
  }, [refreshAdminMenu]);

  useEffect(() => {
    const onPopState = () => {
      setRoutePath(stripBasePath(window.location.pathname, basePath));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [basePath]);

  const navigate = useCallback(
    (nextPath: string) => {
      const normalized = nextPath.startsWith('/') ? nextPath : `/${nextPath}`;
      const fullPath =
        normalized === '/'
          ? basePath
          : `${basePath.replace(/\/+$/, '')}${normalized}`;
      if (typeof window !== 'undefined' && window.location.pathname !== fullPath) {
        window.history.pushState({}, '', fullPath);
      }
      setRoutePath(normalized);
    },
    [basePath],
  );

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout errors
    }
    onAuthChange(null, undefined);
    message.success('Signed out');
  };

  if (needsSetup || !user || (routePath === '/reset-password' && resetToken)) {
    return (
      <AuthView
        api={api}
        title={schema.admin.branding.title ?? 'rvcms'}
        needsSetup={needsSetup}
        initialResetToken={resetToken}
        onResetComplete={() => {
          setResetToken(null);
          navigate('/');
        }}
        onAuthenticated={(authedUser) => {
          onSetupComplete();
          onAuthChange(authedUser, undefined);
          void api
            .me()
            .then((meRes) => onAuthChange(meRes.user, meRes.permissions))
            .catch(() => {});
          navigate('/');
        }}
      />
    );
  }

  const supportsPresign = Boolean(schema.storage?.supportsPresignedUpload);
  const parts = routePath.split('/').filter(Boolean);

  let content = (
    <DashboardView
      api={api}
      schema={schema}
      permissions={permissions}
      onNavigate={navigate}
    />
  );

  if (parts[0] === 'collections' && parts[1]) {
    const collection = schema.collections.find((c) => c.slug === parts[1]);
    const colPerms = permissions?.collections[parts[1]];
    const aiEnabled = Boolean(
      schema.plugins?.some((p) => p.name === 'ai-assistant'),
    );
    if (!collection) {
      content = (
        <Result
          status="404"
          title="Collection not found"
          subTitle={`Collection "${parts[1]}" does not exist.`}
        />
      );
    } else if (parts[2] === 'new') {
      content = (
        <DocumentEditorView
          key={`${collection.slug}:new`}
          api={api}
          collection={collection}
          collections={schema.collections}
          permissions={colPerms}
          canManageRedirects={
            permissions?.system?.redirects ?? user.role === 'admin'
          }
          aiEnabled={aiEnabled}
          supportsPresign={supportsPresign}
          customFields={customFields}
          localization={schema.localization}
          onNavigate={navigate}
        />
      );
    } else if (parts[2]) {
      content = (
        <DocumentEditorView
          key={`${collection.slug}:${parts[2]}`}
          api={api}
          collection={collection}
          collections={schema.collections}
          docId={parts[2]}
          currentUser={user}
          permissions={colPerms}
          canManageRedirects={
            permissions?.system?.redirects ?? user.role === 'admin'
          }
          aiEnabled={aiEnabled}
          supportsPresign={supportsPresign}
          customFields={customFields}
          localization={schema.localization}
          onNavigate={navigate}
        />
      );
    } else {
      content = (
        <CollectionListView
          key={collection.slug}
          api={api}
          collection={collection}
          permissions={colPerms}
          onNavigate={navigate}
        />
      );
    }
  } else if (parts[0] === 'globals' && parts[1]) {
    const globalConfig = schema.globals.find((g) => g.slug === parts[1]);
    const globalPerms = permissions?.globals[parts[1]];
    if (!globalConfig) {
      content = (
        <Result
          status="404"
          title="Global not found"
          subTitle={`Global "${parts[1]}" does not exist.`}
        />
      );
    } else {
      content = (
        <GlobalEditorView
          key={globalConfig.slug}
          api={api}
          globalConfig={globalConfig}
          collections={schema.collections}
          permissions={globalPerms}
          supportsPresign={supportsPresign}
          customFields={customFields}
          localization={schema.localization}
        />
      );
    }
  } else if (parts[0] === 'media') {
    content = (
      <MediaLibraryView
        api={api}
        supportsPresign={supportsPresign}
        storageProvider={schema.storage?.provider}
      />
    );
  } else if (parts[0] === 'users') {
    content = (
      <UsersView
        api={api}
        currentUser={user}
        emailConfigured={Boolean(schema.email)}
      />
    );
  } else if (parts[0] === 'roles') {
    content = <RolesView api={api} schema={schema} />;
  } else if (parts[0] === 'menus') {
    content = (
      <MenusView
        api={api}
        schema={schema}
        onMenusChanged={refreshAdminMenu}
      />
    );
  } else if (parts[0] === 'themes') {
    content = <ThemesView api={api} />;
  } else if (parts[0] === 'forms') {
    content = <FormsView api={api} />;
  } else if (parts[0] === 'redirects') {
    content = <RedirectsView api={api} />;
  } else if (parts[0] === 'content-types') {
    content = (
      <ContentTypesView
        api={api}
        schema={schema}
        onNavigate={navigate}
        onSchemaChanged={async () => {
          await onRefreshSchema();
          refreshAdminMenu();
        }}
      />
    );
  } else if (parts[0] === 'system') {
    content = (
      <SystemView
        api={api}
        onNavigate={navigate}
        onSchemaChanged={async () => {
          await onRefreshSchema();
          refreshAdminMenu();
        }}
      />
    );
  } else if (parts[0] === 'activity') {
    content = (
      <ActivityView api={api} schema={schema} onNavigate={navigate} />
    );
  } else if (parts[0] === 'api-keys') {
    content = <ApiKeysView api={api} onNavigate={navigate} />;
  } else if (parts[0] === 'api-docs') {
    content = <ApiDocsView api={api} />;
  } else if (parts[0] === 'webhooks') {
    content = <WebhooksView api={api} schema={schema} />;
  } else if (parts[0] === 'email') {
    content = <EmailSettingsView api={api} emailInfo={schema.email} />;
  }

  return (
    <AdminShell
      api={api}
      schema={schema}
      user={user}
      permissions={permissions}
      adminMenu={adminMenu}
      routePath={routePath}
      onNavigate={navigate}
      onLogout={() => void handleLogout()}
    >
      {content}
    </AdminShell>
  );
}

export function RVCMSAdminApp({
  apiBasePath = '/api/cms',
  basePath = '/admin',
  initialTheme,
  customFields,
}: RVCMSAdminAppProps) {
  const api = useMemo(() => new RVCMSApiClient(apiBasePath), [apiBasePath]);

  const [schema, setSchema] = useState<AdminSchemaResponse | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<UserPermissionsMap | undefined>(
    undefined,
  );
  const [needsSetup, setNeedsSetup] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getSchema(), api.me()])
      .then(([schemaRes, meRes]) => {
        if (cancelled) return;
        setSchema(schemaRes);
        setUser(meRes.user);
        setPermissions(meRes.permissions);
        setNeedsSetup(meRes.needsSetup);
      })
      .catch((err) => {
        if (cancelled) return;
        setBootError(
          err instanceof Error ? err.message : 'Failed to initialize CMS admin',
        );
      })
      .finally(() => {
        if (!cancelled) setBooting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  const refreshSchema = useCallback(async () => {
    try {
      const [schemaRes, meRes] = await Promise.all([
        api.getSchema(),
        api.me(),
      ]);
      setSchema(schemaRes);
      setUser(meRes.user);
      setPermissions(meRes.permissions);
      setNeedsSetup(meRes.needsSetup);
    } catch {
      // Keep previous schema state on transient failure
    }
  }, [api]);

  const handleAppearanceChange = useCallback(
    async (input: UpdateAppearanceInput) => {
      const res = await api.updateAdminAppearance(input);
      setSchema((prev) =>
        prev
          ? {
              ...prev,
              admin: {
                ...prev.admin,
                theme: {
                  ...prev.admin.theme,
                  defaultTheme: res.activeTheme,
                },
                customization: res.customization,
              },
            }
          : prev,
      );
    },
    [api],
  );

  return (
    <RVCMSThemeProvider
      themeConfig={schema?.admin.theme}
      initialTheme={initialTheme}
      customization={schema?.admin.customization}
      onAppearanceChange={handleAppearanceChange}
    >
      {booting ? (
        <div className="flex min-h-screen items-center justify-center bg-canvas">
          <Spin size="large" />
        </div>
      ) : bootError || !schema ? (
        <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
          <Result
            status="error"
            title="Could not connect to rvcms API"
            subTitle={bootError ?? 'Schema response was empty'}
          />
        </div>
      ) : (
        <AdminUiPrefsProvider>
          <AdminAppInner
            api={api}
            basePath={basePath}
            schema={schema}
            needsSetup={needsSetup}
            user={user}
            permissions={permissions}
            customFields={customFields}
            onAuthChange={(nextUser, nextPerms) => {
              setUser(nextUser);
              setPermissions(nextPerms);
            }}
            onSetupComplete={() => setNeedsSetup(false)}
            onRefreshSchema={refreshSchema}
          />
        </AdminUiPrefsProvider>
      )}
    </RVCMSThemeProvider>
  );
}
