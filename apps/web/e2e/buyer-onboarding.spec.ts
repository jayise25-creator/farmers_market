import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const API_BASE = 'http://localhost:3001/api/v1';

async function signInWithOtp(
  page: Page,
  request: APIRequestContext,
  phoneNumber: string,
): Promise<string> {
  await page.goto('/login');
  await page.getByTestId('login-phone-input').fill(phoneNumber);
  await page.getByTestId('login-send-otp').click();

  const verifyForm = page.locator('form[data-challenge-id]');
  await expect(verifyForm).toBeVisible();
  const challengeId = await verifyForm.getAttribute('data-challenge-id');
  expect(challengeId).toBeTruthy();

  const codeResponse = await request.get(`${API_BASE}/auth/otp/challenges/${challengeId}/test-code`);
  expect(codeResponse.ok()).toBeTruthy();
  const codeEnvelope = (await codeResponse.json()) as { data: { code: string } };

  await page.getByTestId('login-otp-input').fill(codeEnvelope.data.code);
  await page.getByTestId('login-verify-otp').click();

  await expect(page).toHaveURL(/\/onboarding\/buyer$/);
  const accessToken = await page.evaluate(() => window.localStorage.getItem('fm_access_token'));
  expect(accessToken).toBeTruthy();
  return accessToken!;
}

test.describe('Phase 05 Buyer Onboarding E2E', () => {
  test('1. Individual buyer draft -> reload resume -> submit -> profile update', async ({
    page,
    request,
  }) => {
    const suffix = Date.now().toString().slice(-8);
    const phone = `+9191${suffix}`;

    await signInWithOtp(page, request, phone);

    // Wait for initial onboarding state
    await expect(page.getByTestId('onboarding-status-badge')).toHaveText('NOT_STARTED');

    // Step 1
    await page.getByTestId('buyer-type-INDIVIDUAL').click();
    await page.getByTestId('input-contactName').fill('Asha Devi');
    await page.getByTestId('input-contactEmail').fill('asha.e2e@example.com');
    await page.getByTestId('next-step-button').click();

    // Step 2
    await expect(page.getByTestId('input-operatingState')).toBeVisible();
    await page.getByTestId('input-operatingState').fill('Karnataka');
    await page.getByTestId('input-operatingDistrict').fill('Mysuru');
    await page.getByTestId('save-draft-button').click();
    await expect(page.getByTestId('draft-save-status')).toBeVisible();
    await expect(page.getByTestId('onboarding-status-badge')).toHaveText('DRAFT');

    // Reload and verify draft resumption at Step 2 with persisted values
    await page.reload();
    await expect(page.getByTestId('onboarding-status-badge')).toHaveText('DRAFT');
    await expect(page.getByTestId('input-operatingState')).toHaveValue('Karnataka');
    await expect(page.getByTestId('input-operatingDistrict')).toHaveValue('Mysuru');

    // Inspect Step 1 persisted values too
    await page.getByTestId('step-1').click();
    await expect(page.getByTestId('input-contactName')).toHaveValue('Asha Devi');
    await expect(page.getByTestId('input-contactEmail')).toHaveValue('asha.e2e@example.com');

    // Advance to Step 2 and Step 3 Review -> Submit
    await page.getByTestId('next-step-button').click();
    await expect(page.getByTestId('input-operatingState')).toBeVisible();
    await page.getByTestId('next-step-button').click();
    await expect(page.getByTestId('submit-onboarding-button')).toBeVisible();
    await page.getByTestId('submit-onboarding-button').click();

    // Confirm SUBMITTED view & non-empty submittedAt
    await expect(page.getByTestId('onboarding-submitted-view')).toBeVisible();
    await expect(page.getByTestId('onboarding-status-badge')).toHaveText('SUBMITTED');
    const submittedAtText = await page.getByTestId('submitted-at').innerText();
    expect(submittedAtText.trim().length).toBeGreaterThan(2);
    expect(submittedAtText).not.toBe('—');

    // Navigate to Profile & update safe mutable field
    await page.getByTestId('go-to-profile').click();
    await expect(page).toHaveURL(/\/profile\/buyer$/);
    await expect(page.getByTestId('profile-onboarding-status')).toHaveText('SUBMITTED');
    await page.getByTestId('profile-input-contactName').fill('Asha Devi Updated');
    await page.getByTestId('profile-save-button').click();
    await expect(page.getByTestId('profile-save-success')).toBeVisible();
  });

  test('2. Organisation buyer onboarding persists OrganisationProfile and transitions to SUBMITTED', async ({
    page,
    request,
  }) => {
    const suffix = (Date.now() + 1).toString().slice(-8);
    const phone = `+9192${suffix}`;

    await signInWithOtp(page, request, phone);

    await page.getByTestId('buyer-type-ORGANISATION').click();
    await page.getByTestId('input-contactName').fill('Meera Nair');
    await page.getByTestId('input-contactEmail').fill('meera@deccanagro.example');
    await page.getByTestId('next-step-button').click();

    await page.getByTestId('input-legalName').fill('Deccan Agro Buyers Pvt Ltd');
    await page.getByTestId('input-tradeName').fill('Deccan Agro E2E');
    await page.getByTestId('input-organisationType').fill('PRIVATE_LIMITED');
    await page.getByTestId('input-orgContactEmail').fill('ops@deccanagro.example');
    await page.getByTestId('input-contactPhone').fill('+919800000099');
    await page.getByTestId('input-businessAddress').fill('12 Market Yard, Pune');
    await page.getByTestId('input-registeredAddress').fill('12 Market Yard, Pune');
    await page.getByTestId('input-operatingState').fill('Maharashtra');
    await page.getByTestId('input-operatingDistrict').fill('Pune');

    await page.getByTestId('next-step-button').click();
    await expect(page.getByTestId('submit-onboarding-button')).toBeVisible();
    await page.getByTestId('submit-onboarding-button').click();

    await expect(page.getByTestId('onboarding-submitted-view')).toBeVisible();
    await expect(page.getByTestId('submitted-org-tradeName')).toHaveText('Deccan Agro E2E');

    await page.getByTestId('go-to-profile').click();
    await expect(page.getByTestId('profile-onboarding-status')).toHaveText('SUBMITTED');
    await expect(page.getByTestId('profile-org-tradeName')).toHaveText('Deccan Agro E2E');
  });

  test('3. Post-submission guard blocks regression and isolates cross-user onboarding data', async ({
    page,
    request,
  }) => {
    const baseDigits = Date.now().toString().slice(-7);
    const phoneA = `+91930${baseDigits}`;
    const phoneB = `+91931${baseDigits}`;

    // User A creates an organisation onboarding and submits
    const tokenA = await signInWithOtp(page, request, phoneA);

    const orgDraftRes = await request.patch(`${API_BASE}/buyer/onboarding/organisation`, {
      headers: { authorization: `Bearer ${tokenA}` },
      data: {
        legalName: 'User A Org Pvt Ltd',
        tradeName: 'User A Secret Agro',
        organisationType: 'FPO',
        contactEmail: 'a@org.example',
        contactPhone: '+919811112222',
        businessAddress: '101 Mandi Road',
        registeredAddress: '101 Mandi Road',
        operatingState: 'Punjab',
        operatingDistrict: 'Ludhiana',
        contactName: 'User A Buyer',
        buyerContactEmail: 'usera@example.com',
        preferredLocale: 'en',
      },
    });
    expect(orgDraftRes.status()).toBe(200);
    const orgDraftBody = (await orgDraftRes.json()) as {
      data: { buyerProfile: { organisationId: string } };
    };
    const userAOrgId = orgDraftBody.data.buyerProfile.organisationId;

    const submitARes = await request.post(`${API_BASE}/buyer/onboarding/organisation/submit`, {
      headers: { authorization: `Bearer ${tokenA}` },
    });
    expect(submitARes.status()).toBe(201);

    // Reload as User A -> locked submitted view (no draft form)
    await page.reload();
    await expect(page.getByTestId('onboarding-submitted-view')).toBeVisible();
    await expect(page.getByTestId('save-draft-button')).toHaveCount(0);

    // Direct API attempt to revert User A back to DRAFT fails with 409 Conflict
    const revertAttempt = await request.patch(`${API_BASE}/buyer/onboarding/organisation`, {
      headers: { authorization: `Bearer ${tokenA}` },
      data: { organisationId: userAOrgId, tradeName: 'Reverted Name' },
    });
    expect(revertAttempt.status()).toBe(409);

    // Clear User A session and sign in as User B
    await page.evaluate(() => window.localStorage.clear());
    const tokenB = await signInWithOtp(page, request, phoneB);

    // User B starts clean in NOT_STARTED state with none of User A's data
    await expect(page.getByTestId('onboarding-status-badge')).toHaveText('NOT_STARTED');
    await expect(page.getByTestId('input-contactName')).toHaveValue('');

    // User B cannot edit User A's OrganisationProfile (403 Forbidden)
    const crossUserOrgEdit = await request.patch(`${API_BASE}/buyer/onboarding/organisation`, {
      headers: { authorization: `Bearer ${tokenB}` },
      data: { organisationId: userAOrgId, tradeName: 'Unauthorized Edit' },
    });
    expect(crossUserOrgEdit.status()).toBe(403);
  });
});
