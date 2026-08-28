import { db } from '@/lib/db';
import {
  jsonResponse,
  errorResponse,
  requirePermission,
  AUDIT_ACTIONS,
  createAuditLog,
  serializeBigInt,
  JsonParseError,
  parseRequestBody,
  generateNextCode,
} from '@/lib/api-helpers';
import { NextRequest, NextResponse } from 'next/server';
import { createLogger } from '@/lib/logger';
import { ERRORS } from '@/lib/errors';
import { prepareLeadForResponse } from '@/lib/lead-encryption';
import { encryptField, hashField } from '@/lib/encryption';

const log = createLogger('LeadConvert');

// ── POST /api/leads/[id]/convert — Convert lead to customer ──
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authResult = await requirePermission(request, 'LEAD_CONVERT');
    if (authResult instanceof NextResponse) return authResult;
    const { userId, role } = authResult;

    const { id } = await params;

    const existing = await db.lead.findUnique({ where: { id } });
    if (!existing || existing.deletedAt) {
      return errorResponse(ERRORS.NOT_FOUND('سرنخ'), 404);
    }

    // Consultant scope
    if (role === 'CONSULTANT' && existing.assignedUserId !== userId) {
      return errorResponse('شما فقط سرنخ‌های خود را می‌توانید تبدیل کنید', 403);
    }

    // Check lead is not already converted
    if (existing.customerId) {
      return errorResponse(ERRORS.LEAD_ALREADY_CONVERTED, 400);
    }

    // FIX (BUG-006): decrypt phone, detect duplicates, and generate the customer
    // code BEFORE opening the write transaction (generateNextCode runs its own
    // transaction; nesting transactions would deadlock the serialized SQLite writer).
    const { decryptField } = await import('@/lib/encryption');
    const rawPhone = decryptField(existing.phonePrimary);
    const rawPhoneSecondary = existing.phoneSecondary ? decryptField(existing.phoneSecondary) : null;
    const normalizedPhone = rawPhone.replace(/\D/g, '');
    const phoneHash = normalizedPhone ? hashField(normalizedPhone) : null;

    // ── FIX (BUG-006): duplicate-phone guard — converting a lead whose phone already
    // belongs to a customer would silently create a second customer. Reject instead.
    if (phoneHash) {
      const dupCustomer = await db.customer.findFirst({
        where: { phoneHash, deletedAt: null },
        select: { id: true, code: true, fullName: true },
      });
      if (dupCustomer) {
        return jsonResponse({
          warning: true,
          message: ERRORS.LEAD_DUPLICATE_PHONE,
          existingCustomerId: dupCustomer.id,
          existingCustomerCode: dupCustomer.code,
          existingCustomerName: dupCustomer.fullName,
        }, 409);
      }
    }

    // ── FIX (BUG-006): aggregate MAX(code) instead of transferring every code row to
    // JS over the Prisma bridge (O(n) per conversion).
    const customerCode = await generateNextCode('C-', 'customer');

    // Inside transaction: create Customer from Lead data, update Lead
    const result = await db.$transaction(async (tx) => {
      // Create customer from lead data
      const customer = await tx.customer.create({
        data: {
          code: customerCode,
          firstName: existing.firstName,
          lastName: existing.lastName,
          fullName: existing.fullName,
          phonePrimary: encryptField(rawPhone),
          phoneSecondary: rawPhoneSecondary ? encryptField(rawPhoneSecondary) : null,
          phoneHash,
          regionId: existing.regionId || null,
          description: `تبدیل شده از سرنخ ${existing.code}`,
          createdById: userId,
        },
      });

      // Update lead to link to new customer
      await tx.lead.update({
        where: { id },
        data: {
          customerId: customer.id,
          status: 'WON',
        },
      });

      // Adjust lead score
      const { adjustLeadScore } = await import('@/lib/lead-scoring');
      await adjustLeadScore(id, 'CONTRACT_SIGNED', 'Lead converted to customer', tx);

      return customer;
    });

    // Audit log
    await createAuditLog({
      userId,
      action: AUDIT_ACTIONS.CONVERT_LEAD,
      entityType: 'Lead',
      entityId: id,
      oldValue: JSON.stringify({ leadCode: existing.code }),
      newValue: JSON.stringify({ customerId: result.id, customerCode: result.code }),
      ipAddress: request.headers.get('x-forwarded-for') || null,
    });

    // Fetch the updated lead with customer
    const updatedLead = await db.lead.findUnique({
      where: { id },
      include: {
        region: { select: { id: true, name: true } },
        assignedUser: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, code: true } },
        tags: true,
      },
    });

    // K2 FIX: Return 201 since this creates a new Customer entity
    return jsonResponse({
      lead: prepareLeadForResponse(updatedLead),
      customer: serializeBigInt(result),
    }, 201);
  } catch (error) {
    if (error instanceof JsonParseError) return errorResponse(error.message, 400);
    log.error('Lead convert POST error:', error);
    return errorResponse(ERRORS.LEAD_CONVERT_ERROR, 500);
  }
}
