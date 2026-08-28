import { jsonResponse } from '@/lib/api-helpers';
import { APP_NAME, APP_VERSION } from '@/lib/version';

export async function GET() {
  return jsonResponse({ status: 'ok', name: APP_NAME, version: APP_VERSION });
}
