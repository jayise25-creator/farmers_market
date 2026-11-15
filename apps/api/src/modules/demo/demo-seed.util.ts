import {
  BuyerEligibilityStatus,
  BuyerOnboardingStatus,
  BuyerType,
  DemoProduceListingStatus,
  OrganisationMemberRole,
  OrganisationMembershipStatus,
  PrismaClient,
  VerificationAuditAction,
  VerificationDocumentType,
  VerificationStatus,
  VerificationSubjectType,
  VerificationSubmissionStatus,
  VerificationType,
  WhatsAppConversationState,
  WhatsAppMessageDirection,
} from '@prisma/client';

export type DemoPersonaKey =
  | 'BUYER_DRAFT'
  | 'BUYER_PENDING_KYC'
  | 'BUYER_MORE_INFO'
  | 'BUYER_VERIFIED'
  | 'VERIFICATION_OFFICER';

export interface DemoPersonaMeta {
  key: DemoPersonaKey;
  phoneNumber: string;
  email: string;
  displayName: string;
  label: string;
  redirectPath: string;
}

export const DEMO_PERSONAS: Record<DemoPersonaKey, DemoPersonaMeta> = {
  BUYER_DRAFT: {
    key: 'BUYER_DRAFT',
    phoneNumber: '+919000000101',
    email: 'ramesh.traders@demo.agri-market.in',
    displayName: 'Ramesh Traders',
    label: 'Individual Buyer (Draft Resume)',
    redirectPath: '/onboarding/buyer',
  },
  BUYER_PENDING_KYC: {
    key: 'BUYER_PENDING_KYC',
    phoneNumber: '+919000000102',
    email: 'procurement@sahyadrifresh.in',
    displayName: 'Sahyadri Fresh Produce Pvt Ltd',
    label: 'Organisation Buyer (Pending KYC)',
    redirectPath: '/profile/buyer',
  },
  BUYER_MORE_INFO: {
    key: 'BUYER_MORE_INFO',
    phoneNumber: '+919000000103',
    email: 'venkat.spices@demo.agri-market.in',
    displayName: 'Venkateswara Chilli Traders',
    label: 'Buyer (More Info Requested)',
    redirectPath: '/onboarding/buyer/verification',
  },
  VERIFICATION_OFFICER: {
    key: 'VERIFICATION_OFFICER',
    phoneNumber: '+919000000105',
    email: 'officer@agri-market.in',
    displayName: 'Anita Deshmukh (Verification Officer)',
    label: 'Verification Officer Queue',
    redirectPath: '/admin/verification',
  },
  BUYER_VERIFIED: {
    key: 'BUYER_VERIFIED',
    phoneNumber: '+919000000104',
    email: 'harpreet@punjabagroexports.in',
    displayName: 'Punjab Agro Exports',
    label: 'Verified Buyer (Approved)',
    redirectPath: '/profile/buyer',
  },
};

const SAHYADRI_ORG_ID = '00000000-0000-4000-8000-000000000102';
const PUNJAB_AGRO_ORG_ID = '00000000-0000-4000-8000-000000000104';

const ROLES = [
  ['FARMER', 'Manage a farmer profile, farms, produce, and sale decisions.'],
  ['BUYER', 'Discover permitted listings and participate after later eligibility approval.'],
  ['ORGANISATION_ADMINISTRATOR', 'Manage authorised organisation members and invitations.'],
  ['PLATFORM_ADMINISTRATOR', 'Perform authorised internal administration.'],
  ['VERIFICATION_OFFICER', 'Review authorised verification evidence.'],
  ['CUSTOMER_SUPPORT', 'Handle assigned support cases.'],
  ['FINANCE_OFFICER', 'Review authorised finance and reconciliation records.'],
  ['LOGISTICS_OPERATOR', 'Manage authorised logistics operations.'],
] as const;

const PERMISSIONS = [
  ['listing.read.public', 'Read buyer-safe published listing information.'],
  ['listing.manage.own', 'Manage own farmer listings.'],
  ['reserve.read.own', 'Read own farmer reserve terms through the restricted boundary.'],
  ['organisation.act', 'Act for an active buyer organisation membership.'],
  ['verification.review', 'Review assigned verification cases.'],
  ['audit.read', 'Read authorised audit records.'],
  ['organisation.manage.members', 'Manage memberships and invitations in an authorised organisation.'],
  ['admin.manage.accounts', 'Suspend/reactivate accounts and manage authorised role assignments.'],
  ['buyer.profile.read', 'Read own buyer onboarding and profile details.'],
  ['buyer.profile.write', 'Create and update own buyer onboarding draft and profile details.'],
  ['buyer.onboarding.submit', 'Submit own buyer onboarding profile for review.'],
] as const;

export async function seedSystemAndDemoData(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      for (const [code, description] of ROLES) {
        await tx.role.upsert({
          where: { code },
          update: { description },
          create: { code, description },
        });
      }

      for (const [code, description] of PERMISSIONS) {
        await tx.permission.upsert({
          where: { code },
          update: { description },
          create: { code, description },
        });
      }

      const [
        farmerRole,
        buyerRole,
        orgAdminRole,
        platformAdminRole,
        verificationOfficerRole,
      ] = await Promise.all([
        tx.role.findUniqueOrThrow({ where: { code: 'FARMER' } }),
        tx.role.findUniqueOrThrow({ where: { code: 'BUYER' } }),
        tx.role.findUniqueOrThrow({ where: { code: 'ORGANISATION_ADMINISTRATOR' } }),
        tx.role.findUniqueOrThrow({ where: { code: 'PLATFORM_ADMINISTRATOR' } }),
        tx.role.findUniqueOrThrow({ where: { code: 'VERIFICATION_OFFICER' } }),
      ]);

      const permRecords = await tx.permission.findMany({
        where: { code: { in: PERMISSIONS.map(([code]) => code) } },
      });
      const permByCode = new Map(permRecords.map((p) => [p.code, p.id]));

      await tx.rolePermission.createMany({
        data: [
          { roleId: farmerRole.id, permissionId: permByCode.get('listing.manage.own')! },
          { roleId: farmerRole.id, permissionId: permByCode.get('reserve.read.own')! },
          { roleId: buyerRole.id, permissionId: permByCode.get('listing.read.public')! },
          { roleId: buyerRole.id, permissionId: permByCode.get('buyer.profile.read')! },
          { roleId: buyerRole.id, permissionId: permByCode.get('buyer.profile.write')! },
          { roleId: buyerRole.id, permissionId: permByCode.get('buyer.onboarding.submit')! },
          { roleId: orgAdminRole.id, permissionId: permByCode.get('organisation.manage.members')! },
          { roleId: orgAdminRole.id, permissionId: permByCode.get('organisation.act')! },
          { roleId: verificationOfficerRole.id, permissionId: permByCode.get('verification.review')! },
          { roleId: verificationOfficerRole.id, permissionId: permByCode.get('audit.read')! },
          { roleId: verificationOfficerRole.id, permissionId: permByCode.get('buyer.profile.read')! },
          { roleId: verificationOfficerRole.id, permissionId: permByCode.get('listing.read.public')! },
          { roleId: platformAdminRole.id, permissionId: permByCode.get('admin.manage.accounts')! },
          { roleId: platformAdminRole.id, permissionId: permByCode.get('verification.review')! },
          { roleId: platformAdminRole.id, permissionId: permByCode.get('audit.read')! },
        ],
        skipDuplicates: true,
      });

      await tx.platformSetting.upsert({
        where: { key: 'platform.supported-locales' },
        update: { value: ['en', 'hi', 'or', 'kn', 'mr', 'bn', 'pa', 'te', 'ta', 'gu'] },
        create: {
          key: 'platform.supported-locales',
          value: ['en', 'hi', 'or', 'kn', 'mr', 'bn', 'pa', 'te', 'ta', 'gu'],
        },
      });

      const now = new Date();
      const submittedTimePending = new Date(now.getTime() - 4 * 60 * 60 * 1000);
      const submittedTimeMoreInfo = new Date(now.getTime() - 26 * 60 * 60 * 1000);
      const submittedTimeApproved = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);

      // 5. Verification Officer Account (created first so audit events & assignments link cleanly)
      const officerMeta = DEMO_PERSONAS.VERIFICATION_OFFICER;
      const officerUser = await tx.user.upsert({
        where: { phoneNumber: officerMeta.phoneNumber },
        update: {
          email: officerMeta.email,
          displayName: officerMeta.displayName,
          status: 'ACTIVE',
        },
        create: {
          phoneNumber: officerMeta.phoneNumber,
          email: officerMeta.email,
          displayName: officerMeta.displayName,
        },
      });

      await tx.userRole.createMany({
        data: [
          { userId: officerUser.id, roleId: verificationOfficerRole.id },
          { userId: officerUser.id, roleId: platformAdminRole.id },
          { userId: officerUser.id, roleId: buyerRole.id },
        ],
        skipDuplicates: true,
      });

      // 1. Buyer 1 (Draft State): Individual buyer from Nashik, Maharashtra (Ramesh Traders)
      const draftMeta = DEMO_PERSONAS.BUYER_DRAFT;
      const draftUser = await tx.user.upsert({
        where: { phoneNumber: draftMeta.phoneNumber },
        update: {
          email: draftMeta.email,
          displayName: draftMeta.displayName,
          status: 'ACTIVE',
        },
        create: {
          phoneNumber: draftMeta.phoneNumber,
          email: draftMeta.email,
          displayName: draftMeta.displayName,
        },
      });
      await tx.userRole.createMany({
        data: [{ userId: draftUser.id, roleId: buyerRole.id }],
        skipDuplicates: true,
      });

      const draftBuyerProfile = await tx.buyerProfile.upsert({
        where: { userId: draftUser.id },
        update: {
          organisationId: null,
          buyerType: BuyerType.INDIVIDUAL,
          onboardingStatus: BuyerOnboardingStatus.DRAFT,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          submittedAt: null,
          preferredLocale: 'en',
          contactName: 'Ramesh Traders (Ramesh Patil)',
          contactEmail: draftMeta.email,
          operatingState: 'Maharashtra',
          operatingDistrict: 'Nashik',
        },
        create: {
          userId: draftUser.id,
          buyerType: BuyerType.INDIVIDUAL,
          onboardingStatus: BuyerOnboardingStatus.DRAFT,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          submittedAt: null,
          preferredLocale: 'en',
          contactName: 'Ramesh Traders (Ramesh Patil)',
          contactEmail: draftMeta.email,
          operatingState: 'Maharashtra',
          operatingDistrict: 'Nashik',
        },
      });

      await tx.verificationCase.deleteMany({
        where: {
          buyerProfileId: draftBuyerProfile.id,
        },
      });

      // 2. Buyer 2 (Submitted - Pending Verification): Organisation buyer from Bengaluru (Sahyadri Fresh Produce Pvt Ltd)
      const pendingMeta = DEMO_PERSONAS.BUYER_PENDING_KYC;
      const pendingUser = await tx.user.upsert({
        where: { phoneNumber: pendingMeta.phoneNumber },
        update: {
          email: pendingMeta.email,
          displayName: pendingMeta.displayName,
          status: 'ACTIVE',
        },
        create: {
          phoneNumber: pendingMeta.phoneNumber,
          email: pendingMeta.email,
          displayName: pendingMeta.displayName,
        },
      });
      await tx.userRole.createMany({
        data: [
          { userId: pendingUser.id, roleId: buyerRole.id },
          { userId: pendingUser.id, roleId: orgAdminRole.id },
        ],
        skipDuplicates: true,
      });

      await tx.organisation.upsert({
        where: { id: SAHYADRI_ORG_ID },
        update: { legalName: 'Sahyadri Fresh Produce Pvt Ltd' },
        create: { id: SAHYADRI_ORG_ID, legalName: 'Sahyadri Fresh Produce Pvt Ltd' },
      });

      await tx.organisationMember.upsert({
        where: {
          organisationId_userId: { organisationId: SAHYADRI_ORG_ID, userId: pendingUser.id },
        },
        update: {
          memberRole: OrganisationMemberRole.OWNER,
          status: OrganisationMembershipStatus.ACTIVE,
          acceptedAt: submittedTimePending,
          revokedAt: null,
        },
        create: {
          organisationId: SAHYADRI_ORG_ID,
          userId: pendingUser.id,
          memberRole: OrganisationMemberRole.OWNER,
          status: OrganisationMembershipStatus.ACTIVE,
          acceptedAt: submittedTimePending,
        },
      });

      const sahyadriOrgProfile = await tx.organisationProfile.upsert({
        where: { organisationId: SAHYADRI_ORG_ID },
        update: {
          tradeName: 'Sahyadri Fresh Produce Pvt Ltd',
          organisationType: 'PRIVATE_LIMITED',
          contactEmail: 'procurement@sahyadrifresh.in',
          contactPhone: pendingMeta.phoneNumber,
          businessAddress: 'Plot 42, Yeshwanthpur APMC Market Yard, Bengaluru',
          registeredAddress: '18 MG Road, Indiranagar, Bengaluru 560038',
          operatingState: 'Karnataka',
          operatingDistrict: 'Bengaluru Urban',
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt: submittedTimePending,
        },
        create: {
          organisationId: SAHYADRI_ORG_ID,
          tradeName: 'Sahyadri Fresh Produce Pvt Ltd',
          organisationType: 'PRIVATE_LIMITED',
          contactEmail: 'procurement@sahyadrifresh.in',
          contactPhone: pendingMeta.phoneNumber,
          businessAddress: 'Plot 42, Yeshwanthpur APMC Market Yard, Bengaluru',
          registeredAddress: '18 MG Road, Indiranagar, Bengaluru 560038',
          operatingState: 'Karnataka',
          operatingDistrict: 'Bengaluru Urban',
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt: submittedTimePending,
        },
      });

      const pendingBuyerProfile = await tx.buyerProfile.upsert({
        where: { userId: pendingUser.id },
        update: {
          organisationId: SAHYADRI_ORG_ID,
          buyerType: BuyerType.ORGANISATION,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          submittedAt: submittedTimePending,
          preferredLocale: 'en',
          contactName: 'Karthik Gowda',
          contactEmail: pendingMeta.email,
          operatingState: 'Karnataka',
          operatingDistrict: 'Bengaluru Urban',
        },
        create: {
          userId: pendingUser.id,
          organisationId: SAHYADRI_ORG_ID,
          buyerType: BuyerType.ORGANISATION,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          submittedAt: submittedTimePending,
          preferredLocale: 'en',
          contactName: 'Karthik Gowda',
          contactEmail: pendingMeta.email,
          operatingState: 'Karnataka',
          operatingDistrict: 'Bengaluru Urban',
        },
      });

      await tx.verificationCase.deleteMany({
        where: { buyerProfileId: pendingBuyerProfile.id },
      });

      await tx.verificationCase.create({
        data: {
          type: VerificationType.BUYER_ELIGIBILITY,
          subjectType: VerificationSubjectType.BUYER_ORGANISATION,
          buyerProfileId: pendingBuyerProfile.id,
          organisationProfileId: sahyadriOrgProfile.id,
          subjectUserId: pendingUser.id,
          submittedByUserId: pendingUser.id,
          applicantName: 'Sahyadri Fresh Produce Pvt Ltd',
          location: 'Bengaluru Urban, Karnataka',
          gstNumber: '29AABCS1429B1Z1',
          mandiLicense: 'APMC/BLR/2026/08914',
          officerNotes: null,
          status: VerificationStatus.PENDING,
          submissionStatus: VerificationSubmissionStatus.PENDING,
          submittedAt: submittedTimePending,
          documents: {
            create: [
              {
                documentType: VerificationDocumentType.GST_CERTIFICATE,
                documentNumber: '29AABCS1429B1Z1',
                fileName: 'sahyadri-gst-certificate.pdf',
                fileUrl: '/uploads/kyc/sahyadri-gst-certificate.pdf',
                status: VerificationSubmissionStatus.PENDING,
              },
              {
                documentType: VerificationDocumentType.MANDI_APMC_LICENSE,
                documentNumber: 'APMC/BLR/2026/08914',
                fileName: 'yeshwanthpur-apmc-license.pdf',
                fileUrl: '/uploads/kyc/yeshwanthpur-apmc-license.pdf',
                status: VerificationSubmissionStatus.PENDING,
              },
            ],
          },
          auditEvents: {
            create: [
              {
                actorUserId: pendingUser.id,
                action: VerificationAuditAction.SUBMITTED,
                notes: 'Organisation buyer onboarding dossier submitted for review.',
                createdAt: submittedTimePending,
              },
              {
                actorUserId: pendingUser.id,
                action: VerificationAuditAction.DOCUMENT_ADDED,
                notes: 'Uploaded GST Certificate (29AABCS1429B1Z1) & APMC License (APMC/BLR/2026/08914).',
                createdAt: new Date(submittedTimePending.getTime() + 5 * 60 * 1000),
              },
            ],
          },
        },
      });

      // 3. Buyer 3 (Action Required - More Info Requested): Individual buyer from Guntur, Andhra Pradesh
      const moreInfoMeta = DEMO_PERSONAS.BUYER_MORE_INFO;
      const moreInfoUser = await tx.user.upsert({
        where: { phoneNumber: moreInfoMeta.phoneNumber },
        update: {
          email: moreInfoMeta.email,
          displayName: moreInfoMeta.displayName,
          status: 'ACTIVE',
        },
        create: {
          phoneNumber: moreInfoMeta.phoneNumber,
          email: moreInfoMeta.email,
          displayName: moreInfoMeta.displayName,
        },
      });
      await tx.userRole.createMany({
        data: [{ userId: moreInfoUser.id, roleId: buyerRole.id }],
        skipDuplicates: true,
      });

      const moreInfoBuyerProfile = await tx.buyerProfile.upsert({
        where: { userId: moreInfoUser.id },
        update: {
          organisationId: null,
          buyerType: BuyerType.INDIVIDUAL,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          submittedAt: submittedTimeMoreInfo,
          preferredLocale: 'en',
          contactName: 'Venkat Rao (Venkateswara Chilli Traders)',
          contactEmail: moreInfoMeta.email,
          operatingState: 'Andhra Pradesh',
          operatingDistrict: 'Guntur',
        },
        create: {
          userId: moreInfoUser.id,
          buyerType: BuyerType.INDIVIDUAL,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          eligibilityStatus: BuyerEligibilityStatus.PENDING,
          submittedAt: submittedTimeMoreInfo,
          preferredLocale: 'en',
          contactName: 'Venkat Rao (Venkateswara Chilli Traders)',
          contactEmail: moreInfoMeta.email,
          operatingState: 'Andhra Pradesh',
          operatingDistrict: 'Guntur',
        },
      });

      await tx.verificationCase.deleteMany({
        where: { buyerProfileId: moreInfoBuyerProfile.id },
      });

      const moreInfoNote =
        'Please upload a clearer copy of your Guntur Agricultural Market Committee Mandi License showing the 2026 renewal stamp.';

      await tx.verificationCase.create({
        data: {
          type: VerificationType.BUYER_ELIGIBILITY,
          subjectType: VerificationSubjectType.BUYER_INDIVIDUAL,
          buyerProfileId: moreInfoBuyerProfile.id,
          subjectUserId: moreInfoUser.id,
          submittedByUserId: moreInfoUser.id,
          assignedOfficerId: officerUser.id,
          applicantName: 'Venkateswara Chilli Traders',
          location: 'Guntur, Andhra Pradesh',
          gstNumber: '37BHUPR6612K1Z4',
          mandiLicense: 'AMC/GNT/2025/04192',
          officerNotes: moreInfoNote,
          status: VerificationStatus.MORE_INFO_REQUESTED,
          submissionStatus: VerificationSubmissionStatus.MORE_INFO_REQUESTED,
          reviewNotes: moreInfoNote,
          decisionReason: moreInfoNote,
          submittedAt: submittedTimeMoreInfo,
          reviewedAt: new Date(submittedTimeMoreInfo.getTime() + 60 * 60 * 1000),
          documents: {
            create: [
              {
                documentType: VerificationDocumentType.IDENTITY_PAN,
                documentNumber: 'BHUPR6612K',
                fileName: 'venkat-pan-card.pdf',
                fileUrl: '/uploads/kyc/venkat-pan-card.pdf',
                status: VerificationSubmissionStatus.MORE_INFO_REQUESTED,
              },
            ],
          },
          auditEvents: {
            create: [
              {
                actorUserId: moreInfoUser.id,
                action: VerificationAuditAction.SUBMITTED,
                notes: 'Individual buyer onboarding profile submitted.',
                createdAt: submittedTimeMoreInfo,
              },
              {
                actorUserId: moreInfoUser.id,
                action: VerificationAuditAction.DOCUMENT_ADDED,
                notes: 'Uploaded IDENTITY_PAN (BHUPR6612K).',
                createdAt: new Date(submittedTimeMoreInfo.getTime() + 10 * 60 * 1000),
              },
              {
                actorUserId: officerUser.id,
                action: VerificationAuditAction.MORE_INFO_REQUESTED,
                notes: moreInfoNote,
                createdAt: new Date(submittedTimeMoreInfo.getTime() + 60 * 60 * 1000),
              },
            ],
          },
        },
      });

      // 4. Buyer 4 (Approved & Verified): Organisation buyer (Punjab Agro Exports, Ludhiana)
      const verifiedMeta = DEMO_PERSONAS.BUYER_VERIFIED;
      const verifiedUser = await tx.user.upsert({
        where: { phoneNumber: verifiedMeta.phoneNumber },
        update: {
          email: verifiedMeta.email,
          displayName: verifiedMeta.displayName,
          status: 'ACTIVE',
        },
        create: {
          phoneNumber: verifiedMeta.phoneNumber,
          email: verifiedMeta.email,
          displayName: verifiedMeta.displayName,
        },
      });
      await tx.userRole.createMany({
        data: [
          { userId: verifiedUser.id, roleId: buyerRole.id },
          { userId: verifiedUser.id, roleId: orgAdminRole.id },
        ],
        skipDuplicates: true,
      });

      await tx.organisation.upsert({
        where: { id: PUNJAB_AGRO_ORG_ID },
        update: { legalName: 'Punjab Agro Exports' },
        create: { id: PUNJAB_AGRO_ORG_ID, legalName: 'Punjab Agro Exports' },
      });

      await tx.organisationMember.upsert({
        where: {
          organisationId_userId: { organisationId: PUNJAB_AGRO_ORG_ID, userId: verifiedUser.id },
        },
        update: {
          memberRole: OrganisationMemberRole.OWNER,
          status: OrganisationMembershipStatus.ACTIVE,
          acceptedAt: submittedTimeApproved,
          revokedAt: null,
        },
        create: {
          organisationId: PUNJAB_AGRO_ORG_ID,
          userId: verifiedUser.id,
          memberRole: OrganisationMemberRole.OWNER,
          status: OrganisationMembershipStatus.ACTIVE,
          acceptedAt: submittedTimeApproved,
        },
      });

      const punjabOrgProfile = await tx.organisationProfile.upsert({
        where: { organisationId: PUNJAB_AGRO_ORG_ID },
        update: {
          tradeName: 'Punjab Agro Exports',
          organisationType: 'PRIVATE_LIMITED',
          contactEmail: 'harpreet@punjabagroexports.in',
          contactPhone: verifiedMeta.phoneNumber,
          businessAddress: '204 Gill Road Grain Market, Ludhiana',
          registeredAddress: '204 Gill Road Grain Market, Ludhiana 141003',
          operatingState: 'Punjab',
          operatingDistrict: 'Ludhiana',
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt: submittedTimeApproved,
        },
        create: {
          organisationId: PUNJAB_AGRO_ORG_ID,
          tradeName: 'Punjab Agro Exports',
          organisationType: 'PRIVATE_LIMITED',
          contactEmail: 'harpreet@punjabagroexports.in',
          contactPhone: verifiedMeta.phoneNumber,
          businessAddress: '204 Gill Road Grain Market, Ludhiana',
          registeredAddress: '204 Gill Road Grain Market, Ludhiana 141003',
          operatingState: 'Punjab',
          operatingDistrict: 'Ludhiana',
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          submittedAt: submittedTimeApproved,
        },
      });

      const verifiedBuyerProfile = await tx.buyerProfile.upsert({
        where: { userId: verifiedUser.id },
        update: {
          organisationId: PUNJAB_AGRO_ORG_ID,
          buyerType: BuyerType.ORGANISATION,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          eligibilityStatus: BuyerEligibilityStatus.ELIGIBLE,
          submittedAt: submittedTimeApproved,
          preferredLocale: 'en',
          contactName: 'Harpreet Singh Gill',
          contactEmail: verifiedMeta.email,
          operatingState: 'Punjab',
          operatingDistrict: 'Ludhiana',
        },
        create: {
          userId: verifiedUser.id,
          organisationId: PUNJAB_AGRO_ORG_ID,
          buyerType: BuyerType.ORGANISATION,
          onboardingStatus: BuyerOnboardingStatus.SUBMITTED,
          eligibilityStatus: BuyerEligibilityStatus.ELIGIBLE,
          submittedAt: submittedTimeApproved,
          preferredLocale: 'en',
          contactName: 'Harpreet Singh Gill',
          contactEmail: verifiedMeta.email,
          operatingState: 'Punjab',
          operatingDistrict: 'Ludhiana',
        },
      });

      await tx.verificationCase.deleteMany({
        where: { buyerProfileId: verifiedBuyerProfile.id },
      });

      const approvedNote =
        'GSTIN, Certificate of Incorporation, and Ludhiana Mandi Board License verified. Cleared to bid on institutional harvest lots.';

      await tx.verificationCase.create({
        data: {
          type: VerificationType.BUYER_ELIGIBILITY,
          subjectType: VerificationSubjectType.BUYER_ORGANISATION,
          buyerProfileId: verifiedBuyerProfile.id,
          organisationProfileId: punjabOrgProfile.id,
          subjectUserId: verifiedUser.id,
          submittedByUserId: verifiedUser.id,
          assignedOfficerId: officerUser.id,
          applicantName: 'Punjab Agro Exports',
          location: 'Ludhiana, Punjab',
          gstNumber: '03AAECP4912D1ZQ',
          mandiLicense: 'PMB/LDH/2026/11042',
          officerNotes: approvedNote,
          status: VerificationStatus.APPROVED,
          submissionStatus: VerificationSubmissionStatus.APPROVED,
          reviewNotes: approvedNote,
          decisionReason: approvedNote,
          submittedAt: submittedTimeApproved,
          reviewedAt: now,
          documents: {
            create: [
              {
                documentType: VerificationDocumentType.GST_CERTIFICATE,
                documentNumber: '03AAECP4912D1ZQ',
                fileName: 'punjab-agro-gst.pdf',
                fileUrl: '/uploads/kyc/punjab-agro-gst.pdf',
                status: VerificationSubmissionStatus.APPROVED,
              },
              {
                documentType: VerificationDocumentType.MANDI_APMC_LICENSE,
                documentNumber: 'PMB/LDH/2026/11042',
                fileName: 'ludhiana-mandi-license.pdf',
                fileUrl: '/uploads/kyc/ludhiana-mandi-license.pdf',
                status: VerificationSubmissionStatus.APPROVED,
              },
              {
                documentType: VerificationDocumentType.BUSINESS_REGISTRATION,
                documentNumber: 'CIN-U51909PB2018PTC047910',
                fileName: 'punjab-agro-coi.pdf',
                fileUrl: '/uploads/kyc/punjab-agro-coi.pdf',
                status: VerificationSubmissionStatus.APPROVED,
              },
            ],
          },
          auditEvents: {
            create: [
              {
                actorUserId: verifiedUser.id,
                action: VerificationAuditAction.SUBMITTED,
                notes: 'Organisation onboarding profile submitted.',
                createdAt: submittedTimeApproved,
              },
              {
                actorUserId: verifiedUser.id,
                action: VerificationAuditAction.DOCUMENT_ADDED,
                notes: 'Uploaded GSTIN (03AAECP4912D1ZQ), Mandi License (PMB/LDH/2026/11042), and COI.',
                createdAt: new Date(submittedTimeApproved.getTime() + 15 * 60 * 1000),
              },
              {
                actorUserId: officerUser.id,
                action: VerificationAuditAction.APPROVED,
                notes: approvedNote,
                createdAt: now,
              },
            ],
          },
        },
      });

      // 6. WhatsApp Farmer Assistant Conversation & Live Produce Marketplace Demo Data
      const farmerConvo = await tx.whatsAppConversation.upsert({
        where: { phoneNumber: '+91 98450 12345' },
        update: {
          farmerName: 'Basavaraj Patil',
          preferredLocale: 'en',
          state: WhatsAppConversationState.IDLE,
          draftCrop: null,
          draftQtyKg: null,
        },
        create: {
          phoneNumber: '+91 98450 12345',
          farmerName: 'Basavaraj Patil',
          preferredLocale: 'en',
          state: WhatsAppConversationState.IDLE,
        },
      });

      await tx.whatsAppMessage.deleteMany({
        where: { conversationId: farmerConvo.id },
      });

      await tx.whatsAppMessage.createMany({
        data: [
          {
            conversationId: farmerConvo.id,
            direction: WhatsAppMessageDirection.INBOUND,
            text: 'Namaste Krishi Saathi! I harvested fresh chilli and tur dal in Haveri.',
            createdAt: new Date(now.getTime() - 15 * 60 * 1000),
          },
          {
            conversationId: farmerConvo.id,
            direction: WhatsAppMessageDirection.OUTBOUND,
            text:
              '🌾 Namaste Basavaraj Patil ji! Welcome to Krishi Saathi.\n' +
              'Zero commission charged to farmers — you keep 100% of every accepted sale.\n\n' +
              'Reply with any crop name (or tap "Quick-List Byadgi Chilli" below) to receive live bids from KYC-verified buyers!',
            buttonsJson: JSON.stringify([
              { label: '⚡ List Byadgi Chilli (1500 kg)', action: 'QUICK_LIST_CHILLI' },
              { label: '📊 Check My Active Lots', action: 'CHECK_BIDS' },
            ]),
            createdAt: new Date(now.getTime() - 14 * 60 * 1000),
          },
        ],
      });

      await tx.demoProduceListing.deleteMany({});
      await tx.demoProduceListing.createMany({
        data: [
          {
            farmerPhone: '+91 98450 12345',
            farmerName: 'Basavaraj Patil',
            cropName: 'Byadgi Dry Red Chilli (Grade A)',
            quantityKg: 1500,
            reservePricePerKg: 180,
            location: 'Haveri, Karnataka',
            status: DemoProduceListingStatus.OPEN_FOR_BIDS,
            highestBidPerKg: null,
            highestBidderName: null,
            createdAt: new Date(now.getTime() - 10 * 60 * 1000),
          },
          {
            farmerPhone: '+91 98450 67890',
            farmerName: 'Mallikarjun Biradar',
            cropName: 'GI-Tagged Kalaburagi Tur / Arhar Dal',
            quantityKg: 3000,
            reservePricePerKg: 95,
            location: 'Kalaburagi, Karnataka',
            status: DemoProduceListingStatus.OPEN_FOR_BIDS,
            highestBidPerKg: null,
            highestBidderName: null,
            createdAt: new Date(now.getTime() - 8 * 60 * 1000),
          },
          {
            farmerPhone: '+91 98220 44112',
            farmerName: 'Dattatray Shinde',
            cropName: 'Export-Grade Thomson Seedless Grapes',
            quantityKg: 2000,
            reservePricePerKg: 68,
            location: 'Nashik, Maharashtra',
            status: DemoProduceListingStatus.BID_RECEIVED,
            highestBidPerKg: 74,
            highestBidderName: 'Punjab Agro Exports',
            createdAt: new Date(now.getTime() - 6 * 60 * 1000),
          },
        ],
      });
    },
    { maxWait: 5000, timeout: 15000 },
  );
}
