import { RVCMSAdminApp } from '@rvcms/next/admin';
import { getCMS } from '@/cms/rvcms.config';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const cms = await getCMS();
  const initialTheme = await cms.getActiveTheme();

  return (
    <RVCMSAdminApp
      apiBasePath="/api/cms"
      basePath="/admin"
      initialTheme={initialTheme}
    />
  );
}
