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
  | 'FARMER_VERIFIED'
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
  FARMER_VERIFIED: {
    key: 'FARMER_VERIFIED',
    phoneNumber: '+919000000100',
    email: 'basavaraj.patil@farmer.agri-market.in',
    displayName: 'Basavaraj Patil',
    label: 'Farmer (Haveri, Karnataka)',
    redirectPath: '/farmer',
  },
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
    displayName: 'Anita Deshmukh (Human Inspector & Coordinator)',
    label: 'Human Inspector & KYC Queue',
    redirectPath: '/inspector',
  },
  BUYER_VERIFIED: {
    key: 'BUYER_VERIFIED',
    phoneNumber: '+919000000104',
    email: 'harpreet@punjabagroexports.in',
    displayName: 'Punjab Agro Exports',
    label: 'Verified Buyer (Marketplace)',
    redirectPath: '/buyer',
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

      // 0. Farmer Persona (Basavaraj Patil, Haveri, Karnataka)
      const farmerMeta = DEMO_PERSONAS.FARMER_VERIFIED;
      const farmerUser = await tx.user.upsert({
        where: { phoneNumber: farmerMeta.phoneNumber },
        update: {
          email: farmerMeta.email,
          displayName: farmerMeta.displayName,
          status: 'ACTIVE',
        },
        create: {
          phoneNumber: farmerMeta.phoneNumber,
          email: farmerMeta.email,
          displayName: farmerMeta.displayName,
        },
      });
      await tx.userRole.createMany({
        data: [{ userId: farmerUser.id, roleId: farmerRole.id }],
        skipDuplicates: true,
      });
      await tx.farmerProfile.upsert({
        where: { userId: farmerUser.id },
        update: { preferredLocale: 'en', onboardingStatus: 'COMPLETE' },
        create: { userId: farmerUser.id, preferredLocale: 'en', onboardingStatus: 'COMPLETE' },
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
          draftReservePrice: null,
          draftDurationHours: null,
          draftMediaType: null,
          draftMediaUrl: null,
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

      await tx.demoProduceListing.deleteMany({});

      const seededChilliBids = [
        {
          bidId: 'bid-seed-1',
          anonymousBuyerCode: 'Verified Buyer #B-209',
          realBuyerName: 'Sahyadri Fresh Produce Pvt Ltd (Bengaluru)',
          buyerRating: '4.9★ Escrow-Backed',
          deliveryMode: 'FARM_GATE_PICKUP',
          pickupTerms: 'Farm-Gate Pickup (₹0 farmer transport cost)',
          distanceKm: 38,
          bidPerKg: 186,
          transportCostPerKg: 0,
          grossAmount: 279000,
          commissionAmount: 4185,
          transportDeduction: 0,
          netFarmerPayout: 274815,
          netEffectivePerKg: 183.21,
          paymentSpeed: 'Instant T+0 Weighbridge Escrow',
          isAiBestChoice: true,
          aiRecommendationReason:
            'AI Best Choice: Gives you ₹3,045 MORE net cash in hand (₹2,74,815 total / ₹183.21/kg net) after 1.5% platform fee and ₹0 transport/hamali cost (Buyer picks up at your farm gate).',
          createdAt: new Date(now.getTime() - 4 * 60 * 1000).toISOString(),
        },
        {
          bidId: 'bid-seed-2',
          anonymousBuyerCode: 'Verified Buyer #B-315',
          realBuyerName: 'Kaveri Spices & Exports (Mysuru)',
          buyerRating: '4.7★ Escrow-Backed',
          deliveryMode: 'HUB_DELIVERY',
          pickupTerms: 'Mandi Hub Delivery (₹4/kg transport & hamali cost)',
          distanceKm: 190,
          bidPerKg: 188,
          transportCostPerKg: 4,
          grossAmount: 282000,
          commissionAmount: 4230,
          transportDeduction: 6000,
          netFarmerPayout: 271770,
          netEffectivePerKg: 181.18,
          paymentSpeed: 'Instant T+0 Weighbridge Escrow',
          isAiBestChoice: false,
          aiRecommendationReason:
            'Lower net take-home by ₹3,045 because Hub Delivery deducts ₹6,000 (₹4/kg × 1,500 kg) in transport & unloading costs.',
          createdAt: new Date(now.getTime() - 2 * 60 * 1000).toISOString(),
        },
      ];

      const chilliLot = await tx.demoProduceListing.create({
        data: {
          farmerPhone: '+91 98450 12345',
          farmerName: 'Basavaraj Patil',
          cropName: 'Byadgi Dry Red Chilli (Grade A)',
          quantityKg: 1500,
          reservePricePerKg: 180,
          location: 'Haveri, Karnataka',
          status: DemoProduceListingStatus.BID_RECEIVED,
          biddingDurationHours: 6,
          biddingEndsAt: new Date(now.getTime() + 5 * 60 * 60 * 1000),
          mediaType: 'VIDEO_AND_PHOTO',
          mediaSuitabilityNote:
            '20-second Top-to-Bottom Crate Video + Close-Up Pod Photo recommended to prove uniform deep-red colour and zero bottom-layer moisture.',
          mediaUrl: '/demo-media/byadgi-chilli-20s-crate-video.mp4',
          aiVerificationStatus: 'VERIFIED',
          aiConfidenceScore: 96,
          aiQualitySummary:
            'AI Vision Verified (96% Confidence): Export Grade A • Uniform Pod Length • Moisture ~10.8% • Blemish/Rot <0.6% • Continuous Video Frame Check Passed',
          humanVerificationStatus: 'VERIFIED',
          humanVerifierName: 'Ananya Deshmukh (Quality & KYC Inspector)',
          humanVerifiedAt: new Date(now.getTime() - 12 * 60 * 1000),
          farmerConfirmedListing: true,
          anonymousBidsJson: JSON.stringify(seededChilliBids),
          highestBidPerKg: 188,
          highestBidderName: 'Verified Buyer #B-209 (Best Net Payout)',
          createdAt: new Date(now.getTime() - 10 * 60 * 1000),
        },
      });

      const onionLotPendingHuman = await tx.demoProduceListing.create({
        data: {
          farmerPhone: '+91 98450 12345',
          farmerName: 'Basavaraj Patil',
          cropName: 'Nashik Red Onion (55mm+ Export Grade)',
          quantityKg: 2000,
          reservePricePerKg: 32,
          location: 'Haveri, Karnataka',
          status: DemoProduceListingStatus.PENDING_AI_AND_HUMAN_VERIFICATION,
          biddingDurationHours: 12,
          biddingEndsAt: new Date(now.getTime() + 12 * 60 * 60 * 1000),
          mediaType: 'VIDEO_AND_PHOTO',
          mediaSuitabilityNote:
            '20s Heap-Cut Video + Scale Weight Photo is most suitable for Onion lots to verify 55mm+ bulb size and dry outer skin.',
          mediaUrl: '/demo-media/nashik-onion-heap-video.mp4',
          aiVerificationStatus: 'VERIFIED',
          aiConfidenceScore: 95,
          aiQualitySummary:
            'AI Vision Verified (95% Confidence): 55mm+ Export Bulb Size • Outer Skin Dryness 98% • Neck Rot 0.0% • Weight Scale Confirmed',
          humanVerificationStatus: 'PENDING',
          humanVerifierName: null,
          humanVerifiedAt: null,
          farmerConfirmedListing: false,
          anonymousBidsJson: JSON.stringify([]),
          highestBidPerKg: null,
          highestBidderName: null,
          createdAt: new Date(now.getTime() - 8 * 60 * 1000),
        },
      });

      await tx.demoProduceListing.create({
        data: {
          farmerPhone: '+91 98450 67890',
          farmerName: 'Mallikarjun Biradar',
          cropName: 'GI-Tagged Kalaburagi Tur / Arhar Dal',
          quantityKg: 3000,
          reservePricePerKg: 95,
          location: 'Kalaburagi, Karnataka',
          status: DemoProduceListingStatus.OPEN_FOR_BIDS,
          biddingDurationHours: 24,
          biddingEndsAt: new Date(now.getTime() + 22 * 60 * 60 * 1000),
          mediaType: 'PHOTO',
          mediaSuitabilityNote:
            'Close-Up Palm Macro Photo + 10s Pouring Clip is most suitable for pulses to verify grain uniformity and <0.5% foreign matter.',
          mediaUrl: '/demo-media/kalaburagi-tur-dal-macro.jpg',
          aiVerificationStatus: 'VERIFIED',
          aiConfidenceScore: 97,
          aiQualitySummary:
            'AI Vision Verified (97% Confidence): Grade A GI-Standard • Grain Uniformity 98.4% • Foreign Matter 0.2% • Moisture 10.4%',
          humanVerificationStatus: 'VERIFIED',
          humanVerifierName: 'Ananya Deshmukh (Quality & KYC Inspector)',
          humanVerifiedAt: new Date(now.getTime() - 18 * 60 * 1000),
          farmerConfirmedListing: true,
          anonymousBidsJson: JSON.stringify([]),
          highestBidPerKg: null,
          highestBidderName: null,
          createdAt: new Date(now.getTime() - 6 * 60 * 1000),
        },
      });

      await tx.whatsAppMessage.createMany({
        data: [
          {
            conversationId: farmerConvo.id,
            direction: WhatsAppMessageDirection.INBOUND,
            text: 'Namaste Krishi Saathi! I uploaded 20s crate videos for my Byadgi Chilli (6h bidding) and Nashik Onion (12h bidding).',
            createdAt: new Date(now.getTime() - 15 * 60 * 1000),
          },
          {
            conversationId: farmerConvo.id,
            direction: WhatsAppMessageDirection.OUTBOUND,
            text:
              '🌾 *Namaste Basavaraj Patil ji! Welcome to Krishi Saathi.*\n\n' +
              '1️⃣ *Byadgi Dry Red Chilli (1,500 kg • 6h Bidding Window)* — Human Inspector Verified ✅ & Confirmed by You. *2 Anonymous Bids Received!*\n' +
              '   • ⭐ *Best Choice: Verified Buyer #B-209* (@ ₹186/kg, Farm-Gate Pickup ₹0 transport) → *Net In-Hand: ₹2,74,815 (₹183.21/kg)*\n' +
              '   • *Verified Buyer #B-315* (@ ₹188/kg, Hub Delivery -₹6,000 transport) → *Net In-Hand: ₹2,71,770 (₹181.18/kg)*\n' +
              '   _(#B-209 gives you ₹3,045 MORE net cash in hand after all transport & fee costs!)_\n\n' +
              '2️⃣ *Nashik Red Onion (2,000 kg • 12h Window)* — Photo/Video Uploaded • Awaiting Human Inspector approval before we ask your confirmation to list.',
            buttonsJson: JSON.stringify([
              {
                label: '⭐ Accept AI Best Choice: Verified Buyer #B-209 (Net ₹2,74,815)',
                action: `ACCEPT_BID:${chilliLot.id}:Verified Buyer #B-209`,
              },
              {
                label: '✅ Choose Verified Buyer #B-315 Instead (Net ₹2,71,770)',
                action: `ACCEPT_BID:${chilliLot.id}:Verified Buyer #B-315`,
              },
              {
                label: '🚪 Close Bidding Early & Sell Elsewhere (Choose No One — ₹0 Fee)',
                action: `WITHDRAW_SELL_ELSEWHERE:${chilliLot.id}`,
              },
              {
                label: '👩‍🔬 Approve Human Inspector Check for Nashik Onion Lot',
                action: `HUMAN_VERIFY_LOT:${onionLotPendingHuman.id}`,
              },
              {
                label: '🌾 Start New Guided Crop Listing (Set Timer + Photo/Video)',
                action: 'START_GUIDED_LISTING',
              },
            ]),
            createdAt: new Date(now.getTime() - 14 * 60 * 1000),
          },
        ],
      });

      // 7. Enforce expiry on past-due LIVE_FOR_BIDS lots, upgrade legacy SVGs to real crop photography,
      // and ensure our 7 curated harvest lots + 1 pending inspector lot are present with fresh timers.
      await tx.marketListing.updateMany({
        where: {
          status: 'LIVE_FOR_BIDS',
          biddingEndsAt: { lte: now },
        },
        data: {
          status: 'EXPIRED',
          closedReason: 'BIDDING_WINDOW_EXPIRED',
        },
      });

      const curatedLiveShowcase = [
        {
          cropName: 'Byadgi Dry Red Chilli (Grade A)',
          location: 'Haveri, Karnataka',
          quantityKg: 1500,
          reservePricePerKg: 180,
          biddingDurationHours: 8,
          mediaUrl: '/api/v1/marketplace/crop-photo/byadgi-chilli.jpg',
          aiDetectedCrop: 'Byadgi Dry Red Chilli',
          aiGrade: 'A',
          aiConfidence: 95,
          aiExplanation:
            'Uniform deep-red Byadgi chilli pods with clean skin wrinkling and no visible mold or discoloration (Suggested Grade A).',
          verifiedGrade: 'Grade A',
          inspectorNotes:
            'Pods verified clean, sun-dried (<11% moisture), Export Grade A approved.',
          seedSampleBid: true,
        },
        {
          cropName: 'Nashik Red Onion (Export 55mm+)',
          location: 'Nashik, Maharashtra',
          quantityKg: 2400,
          reservePricePerKg: 32,
          biddingDurationHours: 6,
          mediaUrl: '/api/v1/marketplace/crop-photo/nashik-onion.jpg',
          aiDetectedCrop: 'Nashik Red Onion Bulbs',
          aiGrade: 'A',
          aiConfidence: 94,
          aiExplanation:
            '55mm+ deep-crimson onion bulbs with well-cured dry outer tunic and intact roots (Suggested Grade A).',
          verifiedGrade: 'Grade A',
          inspectorNotes:
            'Sorted 55mm+ export bulbs verified zero neck rot and firm bulbs.',
          seedSampleBid: false,
        },
        {
          cropName: 'Kalaburagi Arhar / Tur Dal (GI-Tagged)',
          location: 'Kalaburagi, Karnataka',
          quantityKg: 3000,
          reservePricePerKg: 96,
          biddingDurationHours: 12,
          mediaUrl: '/api/v1/marketplace/crop-photo/tur-dal.jpg',
          aiDetectedCrop: 'Dried Pulses & Lentil Grains',
          aiGrade: 'A',
          aiConfidence: 93,
          aiExplanation:
            'Clean split and whole pulses showing uniform grain size and minimal foreign matter (Suggested Grade A).',
          verifiedGrade: 'Grade A',
          inspectorNotes:
            'GI-tagged Kalaburagi pulse lot verified <10% moisture and machine-cleaned.',
          seedSampleBid: false,
        },
        {
          cropName: 'Sharbati Golden Wheat (Milling Grade)',
          location: 'Sehore, Madhya Pradesh',
          quantityKg: 4500,
          reservePricePerKg: 29,
          biddingDurationHours: 16,
          mediaUrl: '/api/v1/marketplace/crop-photo/wheat-grain.jpg',
          aiDetectedCrop: 'Golden Harvest Wheat',
          aiGrade: 'A',
          aiConfidence: 96,
          aiExplanation:
            'Sun-matured golden Sharbati wheat ears showing full grain fill and clean threshing quality (Suggested Grade A).',
          verifiedGrade: 'Grade A',
          inspectorNotes:
            'High-protein Sharbati lot verified uniform plump amber kernels.',
          seedSampleBid: false,
        },
        {
          cropName: '1121 Basmati Paddy & Long-Grain Rice',
          location: 'Karnal, Haryana',
          quantityKg: 3200,
          reservePricePerKg: 74,
          biddingDurationHours: 18,
          mediaUrl: '/api/v1/marketplace/crop-photo/basmati-rice.jpg',
          aiDetectedCrop: 'Long-Grain Basmati Rice',
          aiGrade: 'A',
          aiConfidence: 94,
          aiExplanation:
            'Slender aged extra-long Basmati kernels with minimal broken grains and natural aroma (Suggested Grade A).',
          verifiedGrade: 'Grade A',
          inspectorNotes:
            'Aged 1121 Basmati lot checked <2% broken ratio, ready for export.',
          seedSampleBid: false,
        },
        {
          cropName: 'Kolar Vine Red Tomato (Fresh Crate)',
          location: 'Kolar, Karnataka',
          quantityKg: 1200,
          reservePricePerKg: 26,
          biddingDurationHours: 5,
          mediaUrl: '/api/v1/marketplace/crop-photo/fresh-tomato.jpg',
          aiDetectedCrop: 'Fresh Red Tomatoes',
          aiGrade: 'A',
          aiConfidence: 95,
          aiExplanation:
            'Firm vine-ripened red tomatoes with smooth unblemished skin and fresh green calyx (Suggested Grade A).',
          verifiedGrade: 'Grade A',
          inspectorNotes:
            'Same-morning harvest crates inspected crisp with zero bruising.',
          seedSampleBid: false,
        },
        {
          cropName: 'Agra Chipping & Table Potato (Bulk Lot)',
          location: 'Agra, Uttar Pradesh',
          quantityKg: 5000,
          reservePricePerKg: 21,
          biddingDurationHours: 24,
          mediaUrl: '/api/v1/marketplace/crop-photo/potato.jpg',
          aiDetectedCrop: 'Fresh Harvested Potatoes',
          aiGrade: 'B',
          aiConfidence: 91,
          aiExplanation:
            'Mixed skin-set cured potatoes with low surface soil and high dry-matter suitability (Suggested Grade B).',
          verifiedGrade: 'Grade B',
          inspectorNotes:
            'Sorted 45mm+ dry tubers cleared for bulk mandi & processor buyers.',
          seedSampleBid: false,
        },
      ];

      for (const [idx, item] of curatedLiveShowcase.entries()) {
        // Upgrade any old SVG preview belonging to this crop
        await tx.marketListing.updateMany({
          where: {
            cropName: item.cropName,
            mediaMimeType: 'image/svg+xml',
          },
          data: {
            mediaUrl: item.mediaUrl,
            mediaMimeType: 'image/jpeg',
          },
        });

        const activeMatch = await tx.marketListing.findFirst({
          where: {
            cropName: item.cropName,
            status: 'LIVE_FOR_BIDS',
            biddingEndsAt: { gt: now },
          },
        });

        if (!activeMatch) {
          const created = await tx.marketListing.create({
            data: {
              farmerUserId: farmerUser.id,
              farmerPhone: farmerMeta.phoneNumber,
              farmerName: farmerMeta.displayName,
              location: item.location,
              sourceChannel: 'WHATSAPP',
              cropName: item.cropName,
              quantityKg: item.quantityKg,
              reservePricePerKg: item.reservePricePerKg,
              biddingDurationHours: item.biddingDurationHours,
              biddingEndsAt: new Date(
                now.getTime() + item.biddingDurationHours * 60 * 60 * 1000,
              ),
              mediaType: 'PHOTO',
              mediaUrl: item.mediaUrl,
              mediaMimeType: 'image/jpeg',
              status: 'LIVE_FOR_BIDS',
              aiDetectedCrop: item.aiDetectedCrop,
              aiMatchesSelectedCrop: true,
              aiGrade: item.aiGrade,
              aiConfidence: item.aiConfidence,
              aiIssuesJson: JSON.stringify([]),
              aiExplanation: item.aiExplanation,
              aiModel: 'gemini-4-hydrogen',
              inspectorStatus: 'APPROVED',
              inspectorUserId: officerUser.id,
              inspectorName: officerMeta.displayName,
              inspectorNotes: item.inspectorNotes,
              verifiedGrade: item.verifiedGrade,
              inspectedAt: new Date(now.getTime() - (40 + idx * 5) * 60 * 1000),
              farmerConfirmedAt: new Date(now.getTime() - (25 + idx * 4) * 60 * 1000),
            },
          });

          if (item.seedSampleBid) {
            await tx.marketBuyerAlias.create({
              data: {
                listingId: created.id,
                buyerUserId: verifiedUser.id,
                aliasCode: 'Verified Buyer #B-209',
                buyerRating: '4.9★ KYC-Verified',
                distanceKm: 42,
              },
            });

            await tx.marketBid.create({
              data: {
                listingId: created.id,
                buyerUserId: verifiedUser.id,
                aliasCode: 'Verified Buyer #B-209',
                buyerRating: '4.9★ KYC-Verified',
                distanceKm: 42,
                amountPerKg: 186,
                deliveryMode: 'FARM_GATE_PICKUP',
                transportCostPerKg: 0,
                grossAmount: 279000,
                commissionAmount: 4185,
                transportDeduction: 0,
                netFarmerPayout: 274815,
                netEffectivePerKg: 183.21,
                status: 'ACTIVE',
              },
            });
          }
        }
      }

      // Ensure at least 1 PENDING_INSPECTOR_REVIEW lot exists with real photo for Inspector Queue
      const existingPendingSoy = await tx.marketListing.findFirst({
        where: {
          cropName: 'Malwa Non-GMO Yellow Soybean',
          status: 'PENDING_INSPECTOR_REVIEW',
        },
      });
      if (!existingPendingSoy) {
        await tx.marketListing.create({
          data: {
            farmerUserId: farmerUser.id,
            farmerPhone: farmerMeta.phoneNumber,
            farmerName: farmerMeta.displayName,
            location: 'Indore, Madhya Pradesh',
            sourceChannel: 'WHATSAPP',
            cropName: 'Malwa Non-GMO Yellow Soybean',
            quantityKg: 2800,
            reservePricePerKg: 48,
            biddingDurationHours: 12,
            mediaType: 'PHOTO',
            mediaUrl: '/api/v1/marketplace/crop-photo/soybean.jpg',
            mediaMimeType: 'image/jpeg',
            status: 'PENDING_INSPECTOR_REVIEW',
            aiDetectedCrop: 'Yellow Soybean Pods',
            aiMatchesSelectedCrop: true,
            aiGrade: 'A',
            aiConfidence: 93,
            aiIssuesJson: JSON.stringify(['Minor pod hull dust on sample batch']),
            aiExplanation:
              'Advisory AI analysis identified plump yellow soybean seeds inside dry mature pods. Forwarded to Human Quality Inspector for final approval.',
            aiModel: 'gemini-4-hydrogen',
            inspectorStatus: 'PENDING',
          },
        });
      }
    },
    { maxWait: 5000, timeout: 15000 },
  );
}
