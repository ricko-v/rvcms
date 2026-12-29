import { createRVCMSRouteHandlers } from '@rvcms/next/api';
import { getCMS } from '@/cms/rvcms.config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const { GET, POST, PATCH, PUT, DELETE } = createRVCMSRouteHandlers(getCMS);
