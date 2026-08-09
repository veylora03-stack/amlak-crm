import { db } from '@/lib/db';
import {
  requirePermission,
  jsonResponse,
  errorResponse,
  getPaginationParams,
  getSearchParams,
  paginatedResponse,
  serializeBigInt,
} from '@/lib/api-helpers';
import { NextRequest, NextResponse } from 'next/server';
import { createLogger } from '@/lib/logger';
const log = createLogger('AuditLogs');

export async function GET(request: NextRequest) {
  try {
    // ── AUTH + RBAC — Only ADMIN/MANAGER can view audit logs ──
    const authResult = await requirePermission(request, 'AUDIT_LOG_READ');
    if (authResult instanceof NextResponse) return authResult;

    const params = getSearchParams(request);
    const { page, pageSize, skip, take } = getPaginationParams(request);

    const where: Record<string, unknown> = {};

    const entityType = params.get('entityType');
    if (entityType) where.entityType = entityType;

    const entityId = params.get('entityId');
    if (entityId) where.entityId = entityId;

    const userId = params.get('userId');
    if (userId) where.userId = userId;

    const action = params.get('action');
    if (action) where.action = { contains: action };

    const dateFrom = params.get('dateFrom');
    const dateTo = params.get('dateTo');
    if (dateFrom || dateTo) {
      const dateFilter: Record<string, unknown> = {};
      if (dateFrom) dateFilter.gte = new Date(dateFrom);
      if (dateTo) dateFilter.lte = new Date(dateTo);
      where.createdAt = dateFilter;
    }

    const [logs, total] = await Promise.all([
      db.auditLog.findMany({
        where,
        skip,
        take,
        include: { user: { select: { id: true, name: true, role: true } } },
        orderBy: { createdAt: 'desc' },
      }),
      db.auditLog.count({ where }),
    ]);

    return jsonResponse(paginatedResponse(serializeBigInt(logs), total, page, pageSize));
  } catch (error) {
    log.error('Audit logs GET error:', error);
    return errorResponse('خطا در دریافت لاگ فعالیت‌ها', 500);
  }
}
