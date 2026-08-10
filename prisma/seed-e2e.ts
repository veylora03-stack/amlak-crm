/**
 * E2E Test Seed Script
 *
 * Seeds the test database with deterministic data for E2E tests.
 * Uses the correct Prisma schema fields.
 */

import { PrismaClient, UserRole, LeadSource, LeadStatus, DealStage, ActivityType, TaskStatus, TaskPriority, CustomerSource, PropertyType, RentalFileStatus } from '@prisma/client';
import { hash } from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding E2E test data...');

  // ── Clean existing data (reverse dependency order) ──
  await prisma.automationExecutionLog.deleteMany();
  await prisma.automationAction.deleteMany();
  await prisma.automationTrigger.deleteMany();
  await prisma.automationRule.deleteMany();
  await prisma.task.deleteMany();
  await prisma.activity.deleteMany();
  await prisma.dealStageHistory.deleteMany();
  await prisma.deal.deleteMany();
  await prisma.leadScoreHistory.deleteMany();
  await prisma.leadTag.deleteMany();
  await prisma.lead.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.savedFilter.deleteMany();
  await prisma.appSetting.deleteMany();
  await prisma.attachment.deleteMany();
  await prisma.propertyMatch.deleteMany();
  await prisma.requirementAmenity.deleteMany();
  await prisma.requirementNeighborhood.deleteMany();
  await prisma.requirementRegion.deleteMany();
  await prisma.followUp.deleteMany();
  await prisma.contactLog.deleteMany();
  await prisma.rentalContract.deleteMany();
  await prisma.customerRequirement.deleteMany();
  await prisma.internalCustomerInfo.deleteMany();
  await prisma.divarCustomerInfo.deleteMany();
  await prisma.customerSourceRecord.deleteMany();
  await prisma.customerRole.deleteMany();
  await prisma.customerTag.deleteMany();
  await prisma.propertyStatusHistory.deleteMany();
  await prisma.rentalInfo.deleteMany();
  await prisma.saleInfo.deleteMany();
  await prisma.property.deleteMany();
  await prisma.neighborhood.deleteMany();
  await prisma.region.deleteMany();
  await prisma.customer.deleteMany();
  await prisma.user.deleteMany();

  console.log('  ✅ Existing data cleaned');

  // ── Create Users ──
  const admin = await prisma.user.create({
    data: { email: 'admin@crm.ir', password: await hash('admin123', 12), name: 'مدیر سیستم', role: UserRole.ADMIN, isActive: true, mustChangePassword: false },
  });
  const manager = await prisma.user.create({
    data: { email: 'manager@crm.ir', password: await hash('manager123', 12), name: 'مدیر فروش', role: UserRole.MANAGER, isActive: true, mustChangePassword: false },
  });
  const consultant = await prisma.user.create({
    data: { email: 'consultant@crm.ir', password: await hash('consultant123', 12), name: 'مشاور املاک', role: UserRole.CONSULTANT, isActive: true, mustChangePassword: false },
  });
  const viewer = await prisma.user.create({
    data: { email: 'viewer@crm.ir', password: await hash('viewer123', 12), name: 'ناظر', role: UserRole.VIEWER, isActive: true, mustChangePassword: false },
  });

  console.log('  ✅ Users created');

  // ── Create Regions ──
  const region1 = await prisma.region.create({
    data: { name: 'ولیعصر', city: 'اصفهان' },
  });
  const region2 = await prisma.region.create({
    data: { name: 'منظریه', city: 'اصفهان' },
  });

  // ── Create Neighborhoods ──
  const n1 = await prisma.neighborhood.create({ data: { name: 'چهارباغ بالا', regionId: region1.id } });
  const n2 = await prisma.neighborhood.create({ data: { name: 'خیابان ولیعصر', regionId: region1.id } });
  const n3 = await prisma.neighborhood.create({ data: { name: 'منظریه شمالی', regionId: region2.id } });

  console.log('  ✅ Regions & neighborhoods created');

  // ── Create Customers ──
  const customers = await Promise.all([
    prisma.customer.create({ data: { code: 'CU-001', firstName: 'رضا', lastName: 'محمدی', fullName: 'رضا محمدی', phonePrimary: '09131234567', source: { create: { source: CustomerSource.DIRECT_CALL } }, createdById: admin.id } }),
    prisma.customer.create({ data: { code: 'CU-002', firstName: 'زهرا', lastName: 'احمدی', fullName: 'زهرا احمدی', phonePrimary: '09137654321', source: { create: { source: CustomerSource.WEBSITE } }, createdById: manager.id } }),
    prisma.customer.create({ data: { code: 'CU-003', firstName: 'علی', lastName: 'حسینی', fullName: 'علی حسینی', phonePrimary: '09131112233', source: { create: { source: CustomerSource.CUSTOMER_REFERRAL } }, createdById: consultant.id } }),
    prisma.customer.create({ data: { code: 'CU-004', firstName: 'مریم', lastName: 'کریمی', fullName: 'مریم کریمی', phonePrimary: '09134445566', source: { create: { source: CustomerSource.DIVAR } }, createdById: consultant.id } }),
    prisma.customer.create({ data: { code: 'CU-005', firstName: 'حسین', lastName: 'رضایی', fullName: 'حسین رضایی', phonePrimary: '09137778899', source: { create: { source: CustomerSource.SOCIAL_MEDIA } }, createdById: manager.id } }),
  ]);

  console.log('  ✅ Customers created');

  // ── Create Properties ──
  const properties = await Promise.all([
    prisma.property.create({
      data: {
        code: 'PR-001',
        title: 'آپارتمان ولیعصر ۱۲۰ متر',
        propertyType: PropertyType.APARTMENT,
        address: 'اصفهان، ولیعصر، چهارباغ بالا',
        regionId: region1.id,
        neighborhoodId: n1.id,
        buildingArea: 120,
        floor: 3,
        totalFloors: 6,
        bedrooms: 2,
        yearBuilt: 1398,
        createdById: admin.id,
        rentalInfo: { create: { mortgageAmount: 5000000000n, rentAmount: 15000000n, fileStatus: RentalFileStatus.AVAILABLE } },
      },
    }),
    prisma.property.create({
      data: {
        code: 'PR-002',
        title: 'ویلای منظریه ۳۰۰ متر',
        propertyType: PropertyType.VILLA,
        address: 'اصفهان، منظریه، منظریه شمالی',
        regionId: region2.id,
        neighborhoodId: n3.id,
        buildingArea: 300,
        floor: 1,
        totalFloors: 2,
        bedrooms: 4,
        yearBuilt: 1395,
        createdById: manager.id,
        rentalInfo: { create: { mortgageAmount: 15000000000n, rentAmount: 40000000n, fileStatus: RentalFileStatus.AVAILABLE } },
      },
    }),
    prisma.property.create({
      data: {
        code: 'PR-003',
        title: 'مغازه چهارباغ ۸۰ متر',
        propertyType: PropertyType.SHOP,
        address: 'اصفهان، ولیعصر',
        regionId: region1.id,
        neighborhoodId: n2.id,
        buildingArea: 80,
        floor: 1,
        totalFloors: 1,
        yearBuilt: 1390,
        createdById: consultant.id,
        rentalInfo: { create: { mortgageAmount: 8000000000n, rentAmount: 25000000n, fileStatus: RentalFileStatus.AVAILABLE } },
      },
    }),
  ]);

  console.log('  ✅ Properties created');

  // ── Create Leads ──
  const leads = await Promise.all([
    prisma.lead.create({
      data: { code: 'LD-001', firstName: 'سعید', lastName: 'موسوی', fullName: 'سعید موسوی', phonePrimary: '09132223344', source: LeadSource.WEBSITE, status: LeadStatus.NEW, score: 30, estimatedValue: 5000000000n, assignedUserId: consultant.id, regionId: region1.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-002', firstName: 'فاطمه', lastName: 'نوری', fullName: 'فاطمه نوری', phonePrimary: '09135556677', email: 'fatemeh@example.com', source: LeadSource.REFERRAL, status: LeadStatus.CONTACTED, score: 50, estimatedValue: 8000000000n, assignedUserId: consultant.id, regionId: region2.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-003', firstName: 'محمد', lastName: 'عباسی', fullName: 'محمد عباسی', phonePrimary: '09138889900', source: LeadSource.DIVAR, status: LeadStatus.QUALIFIED, score: 70, estimatedValue: 12000000000n, assignedUserId: consultant.id, regionId: region1.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-004', firstName: 'نازنین', lastName: 'صادقی', fullName: 'نازنین صادقی', phonePrimary: '09131112233', email: 'nazanin@example.com', source: LeadSource.SOCIAL_MEDIA, status: LeadStatus.PROPOSAL_SENT, score: 80, estimatedValue: 15000000000n, assignedUserId: consultant.id, regionId: region2.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-005', firstName: 'امیر', lastName: 'جعفری', fullName: 'امیر جعفری', phonePrimary: '09134445566', source: LeadSource.DIRECT_CALL, status: LeadStatus.NEGOTIATION, score: 85, estimatedValue: 10000000000n, assignedUserId: consultant.id, regionId: region1.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-006', firstName: 'لیلا', lastName: 'خدایی', fullName: 'لیلا خدایی', phonePrimary: '09137778899', email: 'leila@example.com', source: LeadSource.EMAIL, status: LeadStatus.WON, score: 100, estimatedValue: 7000000000n, assignedUserId: consultant.id, customerId: customers[0].id, regionId: region2.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-007', firstName: 'حسن', lastName: 'رحیمی', fullName: 'حسن رحیمی', phonePrimary: '09130001122', source: LeadSource.COLD_CALL, status: LeadStatus.LOST, score: 20, estimatedValue: 3000000000n, assignedUserId: consultant.id, regionId: region1.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-008', firstName: 'پریسا', lastName: 'توکلی', fullName: 'پریسا توکلی', phonePrimary: '09139998877', email: 'parisa@example.com', source: LeadSource.IN_PERSON, status: LeadStatus.NEW, score: 10, estimatedValue: 6000000000n, assignedUserId: manager.id, regionId: region2.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-009', firstName: 'مهدی', lastName: 'عباسی', fullName: 'مهدی عباسی', phonePrimary: '09131112244', source: LeadSource.ADVERTISEMENT, status: LeadStatus.CONTACTED, score: 40, estimatedValue: 4000000000n, assignedUserId: manager.id, regionId: region1.id },
    }),
    prisma.lead.create({
      data: { code: 'LD-010', firstName: 'شیما', lastName: 'قاسمی', fullName: 'شیما قاسمی', phonePrimary: '09132224455', email: 'shima@example.com', source: LeadSource.OTHER, status: LeadStatus.ARCHIVED, score: 5, estimatedValue: 2000000000n, assignedUserId: consultant.id, regionId: region2.id },
    }),
  ]);

  // Add tags to some leads
  await prisma.leadTag.createMany({
    data: [
      { leadId: leads[0].id, tag: 'VIP' },
      { leadId: leads[0].id, tag: 'فوری' },
      { leadId: leads[2].id, tag: 'بازارگانی' },
      { leadId: leads[3].id, tag: 'VIP' },
      { leadId: leads[4].id, tag: 'فوری' },
    ],
  });

  // Add score history for some leads
  await prisma.leadScoreHistory.createMany({
    data: [
      { leadId: leads[0].id, oldScore: 0, newScore: 30, reason: 'Initial score' },
      { leadId: leads[2].id, oldScore: 30, newScore: 70, reason: 'Qualified' },
      { leadId: leads[3].id, oldScore: 70, newScore: 80, reason: 'Proposal sent' },
    ],
  });

  console.log('  ✅ Leads created');

  // ── Create Deals ──
  const deals = await Promise.all([
    prisma.deal.create({
      data: { code: 'DL-001', title: 'آپارتمان ولیعصر - سعید موسوی', stage: DealStage.QUALIFICATION, value: 5000000000n, probability: 20, leadId: leads[0].id, assignedUserId: consultant.id },
    }),
    prisma.deal.create({
      data: { code: 'DL-002', title: 'ویلای منظریه - فاطمه نوری', stage: DealStage.PROPOSAL, value: 8000000000n, probability: 50, leadId: leads[1].id, assignedUserId: consultant.id },
    }),
    prisma.deal.create({
      data: { code: 'DL-003', title: 'آپارتمان محمد عباسی', stage: DealStage.NEGOTIATION, value: 12000000000n, probability: 70, leadId: leads[2].id, assignedUserId: consultant.id, customerId: customers[2].id },
    }),
    prisma.deal.create({
      data: { code: 'DL-004', title: 'ویلای نازنین صادقی', stage: DealStage.CLOSING, value: 15000000000n, probability: 90, leadId: leads[3].id, assignedUserId: consultant.id, customerId: customers[2].id },
    }),
    prisma.deal.create({
      data: { code: 'DL-005', title: 'مغازه امیر جعفری', stage: DealStage.QUALIFICATION, value: 10000000000n, probability: 15, leadId: leads[4].id, assignedUserId: consultant.id },
    }),
    prisma.deal.create({
      data: { code: 'DL-006', title: 'قرارداد لیلا خدایی', stage: DealStage.WON, value: 7000000000n, probability: 100, leadId: leads[5].id, assignedUserId: consultant.id, customerId: customers[0].id },
    }),
    prisma.deal.create({
      data: { code: 'DL-007', title: 'قرارداد حسن رحیمی', stage: DealStage.LOST, value: 3000000000n, probability: 0, leadId: leads[6].id, assignedUserId: consultant.id },
    }),
    prisma.deal.create({
      data: { code: 'DL-008', title: 'آپارتمان پریسا توکلی', stage: DealStage.PROPOSAL, value: 6000000000n, probability: 40, leadId: leads[7].id, assignedUserId: manager.id },
    }),
  ]);

  // Deal stage history
  await prisma.dealStageHistory.createMany({
    data: [
      { dealId: deals[0].id, newStage: DealStage.QUALIFICATION, changedBy: consultant.id, note: 'Deal created' },
      { dealId: deals[1].id, oldStage: DealStage.QUALIFICATION, newStage: DealStage.PROPOSAL, changedBy: consultant.id, note: 'Proposal sent' },
      { dealId: deals[2].id, oldStage: DealStage.PROPOSAL, newStage: DealStage.NEGOTIATION, changedBy: consultant.id, note: 'Negotiation started' },
      { dealId: deals[3].id, oldStage: DealStage.NEGOTIATION, newStage: DealStage.CLOSING, changedBy: consultant.id, note: 'Moving to closing' },
      { dealId: deals[5].id, oldStage: DealStage.CLOSING, newStage: DealStage.WON, changedBy: consultant.id, note: 'Deal won!' },
      { dealId: deals[6].id, oldStage: DealStage.NEGOTIATION, newStage: DealStage.LOST, changedBy: consultant.id, note: 'Deal lost' },
    ],
  });

  console.log('  ✅ Deals created');

  // ── Create Activities ──
  const activities = await Promise.all([
    prisma.activity.create({
      data: { type: ActivityType.CALL, subject: 'تماس اولیه با سعید موسوی', description: 'مشتری علاقه‌مند به آپارتمان ولیعصر', userId: consultant.id, leadId: leads[0].id, startDate: new Date('2025-01-15T10:00:00Z'), duration: 15 },
    }),
    prisma.activity.create({
      data: { type: ActivityType.MEETING, subject: 'جلسه با فاطمه نوری', description: 'بازدید از ویلای منظریه', userId: consultant.id, leadId: leads[1].id, dealId: deals[1].id, startDate: new Date('2025-01-16T14:00:00Z'), duration: 60, location: 'منظریه شمالی' },
    }),
    prisma.activity.create({
      data: { type: ActivityType.NOTE, subject: 'یادداشت محمد عباسی', description: 'مشتری درخواست تخفیف کرده', userId: consultant.id, leadId: leads[2].id, dealId: deals[2].id, startDate: new Date('2025-01-17T09:00:00Z') },
    }),
    prisma.activity.create({
      data: { type: ActivityType.EMAIL, subject: 'ارسال پیشنهاد به نازنین صادقی', description: 'پیشنهاد قیمت و شرایط', userId: consultant.id, leadId: leads[3].id, dealId: deals[3].id, startDate: new Date('2025-01-18T11:00:00Z') },
    }),
    prisma.activity.create({
      data: { type: ActivityType.CALL, subject: 'پیگیری امیر جعفری', description: 'مشتری در حال بررسی', userId: consultant.id, leadId: leads[4].id, dealId: deals[4].id, startDate: new Date('2025-01-19T16:00:00Z'), duration: 10 },
    }),
    prisma.activity.create({
      data: { type: ActivityType.MEETING, subject: 'امضای قرارداد لیلا خدایی', description: 'قرارداد نهایی امضا شد', userId: consultant.id, leadId: leads[5].id, dealId: deals[5].id, customerId: customers[0].id, startDate: new Date('2025-01-20T10:00:00Z'), duration: 90, isCompleted: true, completedAt: new Date('2025-01-20T11:30:00Z'), location: 'دفتر مرکزی' },
    }),
    prisma.activity.create({
      data: { type: ActivityType.NOTE, subject: 'دلیل از دست دادن حسن رحیمی', description: 'قیمت رقیب پایین‌تر بود', userId: consultant.id, leadId: leads[6].id, dealId: deals[6].id, startDate: new Date('2025-01-21T09:00:00Z') },
    }),
    prisma.activity.create({
      data: { type: ActivityType.CALL, subject: 'تماس با پریسا توکلی', description: 'معرفی املاک جدید', userId: manager.id, leadId: leads[7].id, dealId: deals[7].id, startDate: new Date('2025-01-22T13:00:00Z'), duration: 20 },
    }),
    prisma.activity.create({
      data: { type: ActivityType.NOTE, subject: 'یادداشت رضا محمدی', description: 'مشتری قدیمی، بازگشت برای خرید', userId: admin.id, customerId: customers[0].id, startDate: new Date('2025-01-23T10:00:00Z') },
    }),
    prisma.activity.create({
      data: { type: ActivityType.MEETING, subject: 'جلسه مشاوره زهرا احمدی', description: 'بررسی نیازهای مشتری', userId: manager.id, customerId: customers[1].id, startDate: new Date('2025-01-24T15:00:00Z'), duration: 45 },
    }),
  ]);

  console.log('  ✅ Activities created');

  // ── Create Tasks ──
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const tasks = await Promise.all([
    prisma.task.create({
      data: { title: 'پیگیری لید سعید موسوی', description: 'تماس مجدد برای رزرو بازدید', status: TaskStatus.TODO, priority: TaskPriority.HIGH, dueDate: tomorrow, assignedUserId: consultant.id, createdById: manager.id, leadId: leads[0].id, dealId: deals[0].id },
    }),
    prisma.task.create({
      data: { title: 'ارسال پیشنهاد قیمت فاطمه نوری', description: 'تهیه و ارسال پیشنهاد رسمی', status: TaskStatus.IN_PROGRESS, priority: TaskPriority.HIGH, dueDate: tomorrow, assignedUserId: consultant.id, createdById: consultant.id, leadId: leads[1].id, dealId: deals[1].id },
    }),
    prisma.task.create({
      data: { title: 'بازدید ملک با محمد عباسی', description: 'بازدید از آپارتمان ولیعصر', status: TaskStatus.TODO, priority: TaskPriority.MEDIUM, dueDate: nextWeek, assignedUserId: consultant.id, createdById: consultant.id, leadId: leads[2].id, dealId: deals[2].id },
    }),
    prisma.task.create({
      data: { title: 'مذاکره نهایی نازنین صادقی', description: 'توافق نهایی روی شرایط', status: TaskStatus.TODO, priority: TaskPriority.URGENT, dueDate: tomorrow, assignedUserId: consultant.id, createdById: manager.id, leadId: leads[3].id, dealId: deals[3].id },
    }),
    prisma.task.create({
      data: { title: 'بررسی تخفیف امیر جعفری', description: 'بررسی امکان تخفیف با مدیریت', status: TaskStatus.TODO, priority: TaskPriority.MEDIUM, dueDate: nextWeek, assignedUserId: consultant.id, createdById: consultant.id, leadId: leads[4].id, dealId: deals[4].id },
    }),
    prisma.task.create({
      data: { title: 'اقدامات پس از فروش لیلا خدایی', description: 'ارسال قرارداد و فاکتور', status: TaskStatus.DONE, priority: TaskPriority.HIGH, dueDate: yesterday, assignedUserId: consultant.id, createdById: admin.id, leadId: leads[5].id, dealId: deals[5].id, completedAt: new Date() },
    }),
    prisma.task.create({
      data: { title: 'بازاریابی مجدد حسن رحیمی', description: 'بررسی امکان بازگشت مشتری', status: TaskStatus.CANCELLED, priority: TaskPriority.LOW, dueDate: yesterday, assignedUserId: consultant.id, createdById: consultant.id, leadId: leads[6].id, dealId: deals[6].id },
    }),
    prisma.task.create({
      data: { title: 'تهیه گزارش فروش هفتگی', description: 'جمع‌آوری آمار و گزارش', status: TaskStatus.TODO, priority: TaskPriority.MEDIUM, dueDate: nextWeek, assignedUserId: manager.id, createdById: admin.id },
    }),
  ]);

  console.log('  ✅ Tasks created');

  console.log('\n🎉 E2E test data seeded successfully!');
  console.log('  Users: 4 (ADMIN, MANAGER, CONSULTANT, VIEWER)');
  console.log('  Regions: 2');
  console.log('  Customers: 5');
  console.log('  Properties: 3');
  console.log('  Leads: 10');
  console.log('  Deals: 8');
  console.log('  Activities: 10');
  console.log('  Tasks: 8');
}

main()
  .catch((e) => {
    console.error('❌ E2E seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
