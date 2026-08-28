import { db } from '@/lib/db';
import {
  jsonResponse,
  errorResponse,
  requireAuth,
  requirePermission,
  getUserId,
  getUserRole,
  AUDIT_ACTIONS,
  createAuditLog,
  getBooleanFilter,
  getPaginationParams,
  getOrderBy,
  paginatedResponse,
  getSearchParams,
  serializeBigInt,
  createWithCode,
  parseBigIntFilter,
  JsonParseError,
  parseRequestBody,
  validateEnum,
  validatePhone,
  validateStringLength,
  validateRange,
  safeParseInt,
  getIranToday,
} from '@/lib/api-helpers';
import { NextRequest, NextResponse } from 'next/server';
import { createLogger } from '@/lib/logger';
import { ERRORS } from '@/lib/errors';
import { encryptCustomerFields, decryptCustomerFields } from '@/lib/field-encryption';
import { hashField } from '@/lib/encryption';
const log = createLogger('Customers');

export async function GET(request: NextRequest) {
  try {
    // ── FIX 1: Auth + permission check ──
    const authResult = await requirePermission(request, 'CUSTOMER_READ');
    if (authResult instanceof NextResponse) return authResult;
    const { userId, role } = authResult;

    const params = getSearchParams(request);
    const { page, pageSize, skip, take } = getPaginationParams(request);
    const isDeleted = getBooleanFilter(params, 'isDeleted');

    // ── Soft-delete filter: hide soft-deleted customers by default ──
    const where: Record<string, unknown> = {};
    where.deletedAt = isDeleted === true ? { not: null } : null;

    // ── AND groups (roleScope / search / relation filters) ──
    const and: Record<string, unknown>[] = [];

    // ── FIX 10: Consultant/Viewer scope — only see own customers ──
    if (role === 'CONSULTANT' || role === 'VIEWER') {
      and.push({
        OR: [
          { createdById: userId },
          { divarInfo: { consultantId: userId } },
          { internalInfo: { consultantId: userId } },
        ],
      });
    }

    // ── Search: name / code / phone (via phoneHash) ──
    const search = params.get('search');
    if (search) {
      const searchOr: Record<string, unknown>[] = [
        { fullName: { contains: search } },
        { firstName: { contains: search } },
        { lastName: { contains: search } },
        { code: { contains: search } },
      ];
      // Phone search uses the hashed, normalized number (phonePrimary is encrypted at rest)
      const digits = search.replace(/\D/g, '');
      if (digits.length >= 4) {
        searchOr.push({ phoneHash: hashField(digits) });
      }
      and.push({ OR: searchOr });
    }

    // ── Source filter (one-to-one relation) ──
    const source = params.get('source');
    if (source) {
      and.push({ source: { source } });
    }

    // ── Region filter ──
    const regionId = params.get('regionId');
    if (regionId) {
      where.regionId = regionId;
    }

    // ── Role filter ──
    const roleFilter = params.get('role');
    if (roleFilter) {
      where.roles = { some: { role: roleFilter } };
    }

    // ── Tag filter ──
    const tag = params.get('tag');
    if (tag) {
      where.tags = { some: { tag } };
    }

    // ── Importance filter ──
    const importance = params.get('importance');
    if (importance) {
      const val = safeParseInt(importance);
      if (val !== undefined) where.importance = val;
    }

    // ── Cooperation status filter ──
    const cooperationStatus = params.get('cooperationStatus');
    if (cooperationStatus) {
      where.cooperationStatus = cooperationStatus;
    }

    // ── Follow-up filter (customers needing follow-up today/overdue) ──
    const followUpFilter = params.get('followUp');
    if (followUpFilter === 'today') {
      const { today, tomorrow } = getIranToday();
      where.nextFollowUpDate = { gte: today, lt: tomorrow };
    } else if (followUpFilter === 'overdue') {
      const { today } = getIranToday();
      where.nextFollowUpDate = { lt: today };
    }

    // ── Divar-uncontacted boolean filter ──
    const divarUncontacted = getBooleanFilter(params, 'divarUncontacted');
    if (divarUncontacted === true) {
      where.divarInfo = { contacted: false };
    }

    // ── Merge AND groups into the where clause ──
    if (and.length === 1) {
      Object.assign(where, and[0]);
    } else if (and.length > 1) {
      where.AND = and;
    }

    const [customers, total] = await Promise.all([
      db.customer.findMany({
        where,
        skip,
        take,
        include: {
          region: { select: { id: true, name: true } },
          createdBy: { select: { id: true, name: true } },
          roles: true,
          tags: true,
          source: true,
          divarInfo: true,
          internalInfo: true,
        },
        orderBy: getOrderBy(request),
      }),
      db.customer.count({ where }),
    ]);

    // Decrypt sensitive fields before sending to client
    const decryptedCustomers = customers.map((c) => decryptCustomerFields(c));

    return jsonResponse(paginatedResponse(decryptedCustomers, total, page, pageSize));
  } catch (error) {
    log.error('Customers GET error:', error);
    return errorResponse(ERRORS.CUSTOMER_GET_ERROR, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    // ── FIX 1: Auth + permission check ──
    const authResult = await requirePermission(request, 'CUSTOMER_CREATE');
    if (authResult instanceof NextResponse) return authResult;
    const { userId, role } = authResult;

    const body = await parseRequestBody(request);

    // ── H6 FIX: Enum validation ──
    const enumErr = validateEnum('منبع مشتری', body.source, 'customerSource');
    if (enumErr) return enumErr;
    if (body.roles && Array.isArray(body.roles)) {
      for (const r of body.roles) {
        const roleErr = validateEnum('نقش مشتری', typeof r === 'string' ? r : r.role, 'customerRoleType');
        if (roleErr) return roleErr;
      }
    }

    // ── FIX 12: Required field validation ──
    if (!body.firstName || typeof body.firstName !== 'string' || body.firstName.trim() === '') {
      return errorResponse('نام (firstName) الزامی است', 400);
    }
    if (!body.phonePrimary || typeof body.phonePrimary !== 'string' || body.phonePrimary.trim() === '') {
      return errorResponse('شماره تلفن اصلی (phonePrimary) الزامی است', 400);
    }

    // ── L4 FIX: Phone number format validation ──
    const phoneErr = validatePhone('تلفن اصلی', body.phonePrimary);
    if (phoneErr) return phoneErr;
    if (body.phoneSecondary) {
      const phoneErr2 = validatePhone('تلفن دوم', body.phoneSecondary);
      if (phoneErr2) return phoneErr2;
    }

    // ── L5 FIX: String length validation ──
    const strErr =
      validateStringLength('نام', body.firstName, 50) ||
      validateStringLength('نام خانوادگی', body.lastName, 50) ||
      validateStringLength('آدرس', body.address, 500) ||
      validateStringLength('توضیحات', body.description, 2000);
    if (strErr) return strErr;

    // ── L6 FIX: Numeric range validation ──
    const rangeErr = validateRange('اهمیت', body.importance, 0, 5);
    if (rangeErr) return rangeErr;

    // Duplicate phone check — use phoneHash since phonePrimary is encrypted
    if (body.phonePrimary) {
      const normalized = body.phonePrimary.replace(/\D/g, '');
      const phoneHash = hashField(normalized);
      const existing = await db.customer.findFirst({
        where: { phoneHash, deletedAt: null },
      });
      if (existing) {
        // ── L1 FIX: Only return ID and code, not full PII ──
        return jsonResponse({
          warning: true,
          message: 'شماره تلفن تکراری',
          existingCustomerId: existing.id,
          existingCustomerCode: existing.code,
        }, 409);
      }
    }

    // ── H3+H4 FIX: Atomic creation with code retry + transaction for all secondary creates ──
    const fullName = `${body.firstName || ''} ${body.lastName || ''}`.trim();

    // Encrypt sensitive fields before saving
    const encryptedBody = encryptCustomerFields(body);

    const customer = await createWithCode('C-', 'customer', async (code) => {
      return await db.$transaction(async (tx) => {
        const cust = await tx.customer.create({
          data: {
            code,
            firstName: body.firstName || '',
            lastName: body.lastName || '',
            fullName: fullName || code,
            phonePrimary: encryptedBody.phonePrimary || '',
            phoneSecondary: encryptedBody.phoneSecondary || null,
            phoneHash: encryptedBody.phoneHash || null,
            phoneFixed: body.phoneFixed || null,
            nationalId: encryptedBody.nationalId || null,
            nationalIdHash: encryptedBody.nationalIdHash || null,
            address: body.address || null,
            regionId: body.regionId || null,
            birthDate: body.birthDate || null,
            gender: body.gender || null,
            description: body.description || null,
            importance: body.importance || 0,
            cooperationStatus: body.cooperationStatus || null,
            nextFollowUpDate: body.nextFollowUpDate ? new Date(body.nextFollowUpDate) : null,
            createdById: userId,
          },
        });

        // ── H4: Secondary creates now inside transaction (atomic) ──
        // Create source record
        if (body.source) {
          await tx.customerSourceRecord.create({
            data: {
              customerId: cust.id,
              source: body.source,
            },
          });
        }

        // Create roles
        if (body.roles && Array.isArray(body.roles) && body.roles.length > 0) {
          await tx.customerRole.createMany({
            data: body.roles.map((roleItem: string) => ({
              customerId: cust.id,
              role: roleItem,
            })),
          });
        }

        // Create tags
        if (body.tags && Array.isArray(body.tags) && body.tags.length > 0) {
          await tx.customerTag.createMany({
            data: body.tags.map((tagItem: string) => ({
              customerId: cust.id,
              tag: tagItem,
            })),
          });
        }

        // Create divar info if source is DIVAR
        if (body.source === 'DIVAR' && body.divarInfo) {
          await tx.divarCustomerInfo.create({
            data: {
              customerId: cust.id,
              divarAdCode: body.divarInfo.divarAdCode || null,
              divarAdLink: body.divarInfo.divarAdLink || null,
              divarAdTitle: body.divarInfo.divarAdTitle || null,
              divarViewDate: body.divarInfo.divarViewDate || null,
              entryDate: body.divarInfo.entryDate || null,
              contacted: body.divarInfo.contacted || false,
              smsSent: body.divarInfo.smsSent || false,
              firstContactMethod: body.divarInfo.firstContactMethod || null,
              cooperationOffered: body.divarInfo.cooperationOffered || false,
              cooperationResult: body.divarInfo.cooperationResult || null,
              cooperationType: body.divarInfo.cooperationType || null,
              conversationResult: body.divarInfo.conversationResult || null,
              nextFollowUpDate: body.divarInfo.nextFollowUpDate || null,
            },
          });
        }

        // Create internal info if source is IN_PERSON
        if (body.source === 'IN_PERSON' && body.internalInfo) {
          await tx.internalCustomerInfo.create({
            data: {
              customerId: cust.id,
              visitReason: body.internalInfo.visitReason || null,
              visitResult: body.internalInfo.visitResult || null,
              visitDate: body.internalInfo.visitDate || null,
            },
          });
        }

        return cust;
      });
    });

    // Fetch the complete customer with relations
    const completeCustomer = await db.customer.findUnique({
      where: { id: customer.id },
      include: {
        region: true,
        createdBy: { select: { id: true, name: true, email: true } },
        roles: true,
        tags: true,
        source: true,
        divarInfo: true,
        internalInfo: true,
      },
    });

    // ── FIX 2: Use createAuditLog with AUDIT_ACTIONS ──
    // ── FIX 3: Use userId from session for audit log ──
    await createAuditLog({
      userId,
      action: AUDIT_ACTIONS.CREATE_CUSTOMER,
      entityType: 'Customer',
      entityId: customer.id,
      oldValue: null,
      newValue: JSON.stringify(serializeBigInt(body)),
      ipAddress: request.headers.get('x-forwarded-for') || null,
    });

    // Decrypt sensitive fields before sending to client
    const decryptedCustomer = decryptCustomerFields(completeCustomer);

    return jsonResponse(decryptedCustomer, 201);
  } catch (error) {
    if (error instanceof JsonParseError) return errorResponse(error.message, 400);
    log.error('Customers POST error:', error);
    return errorResponse('خطا در ایجاد مشتری جدید', 500);
  }
}
