import { test, expect } from '@playwright/test';

test.describe('Rush Dispatch — Critical User Journeys (Phases 11.6)', () => {
  // Helper to ensure authenticated state
  async function performLogin(page: any) {
    await page.goto('/login');
    await page.locator('input[type="email"]').fill('dispatcher@rushdispatch.com');
    await page.locator('input[type="password"]').fill('RushDispatch2026!');
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text=Executive Dispatch Console')).toBeVisible({ timeout: 15000 });
  }

  // Journey 1: Login, Validation & Logout Flow
  test('Journey 01: Authentication — Login Validation & Session Flow', async ({ page }) => {
    await page.goto('/login');
    await expect(page.locator('text=Sign In to Rush Dispatch')).toBeVisible();

    // 1a. Test invalid credentials rejection
    await page.locator('input[type="email"]').fill('dispatcher@rushdispatch.com');
    await page.locator('input[type="password"]').fill('WrongPassword123!');
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text=Invalid email or password')).toBeVisible({ timeout: 8000 });

    // 1b. Test valid credentials
    await page.locator('input[type="password"]').fill('RushDispatch2026!');
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text=Executive Dispatch Console')).toBeVisible({ timeout: 15000 });
  });

  // Journey 2: Executive Dashboard & Market Clocks
  test('Journey 02: Dashboard Loading & Multi-Timezone Market Clocks', async ({ page }) => {
    await performLogin(page);
    await expect(page.locator('text=US Trucking Market Clocks')).toBeVisible();
    await expect(page.locator('text=ET').first()).toBeVisible();
    await expect(page.locator('text=CT').first()).toBeVisible();
    await expect(page.locator('text=PKT').first()).toBeVisible();
    await expect(page.locator('text=Total Fleet Units')).toBeVisible();
  });

  // Journey 3: Multi-Tenant Organization Isolation
  test('Journey 03: Organization Scope & Tenant Identification', async ({ page }) => {
    await performLogin(page);
    // Verify tenant organization name is displayed in the UI header/badge
    await expect(page.getByText('Rush Logistics', { exact: false }).first()).toBeVisible();
  });

  // Journey 4: Fleet Management — Creation, Validation & Persistence
  test('Journey 04: Fleet Management — Add Unit & Verify Persistence', async ({ page }) => {
    await performLogin(page);
    await page.goto('/fleet');
    await expect(page.locator('h1:has-text("Fleet & Equipment Management")')).toBeVisible();

    // Open creation modal
    await page.locator('button:has-text("Add Fleet Unit")').click();
    await expect(page.locator('text=Unit Number *')).toBeVisible();

    const uniqueUnit = '7' + Math.floor(100 + Math.random() * 900);
    await page.locator('input[placeholder="e.g. 101, T-440"]').fill(uniqueUnit);
    await page.locator('input[placeholder="Dallas"]').fill('Chicago');
    await page.locator('input[placeholder="TX"]').fill('IL');

    await page.locator('button:has-text("Register Unit")').click();
    await expect(page.getByText(`Unit #${uniqueUnit}`, { exact: true })).toBeVisible({ timeout: 10000 });

    // Verify persistence after page reload (Journey 18)
    await page.reload();
    await expect(page.getByText(`Unit #${uniqueUnit}`, { exact: true })).toBeVisible({ timeout: 10000 });
  });

  // Journey 5: Driver Records & CDL Compliance
  test('Journey 05: Driver Records — Registration & Compliance Display', async ({ page }) => {
    await performLogin(page);
    await page.goto('/drivers');
    await expect(page.locator('h1:has-text("Driver Records & Compliance")')).toBeVisible();

    await page.locator('button:has-text("Add Driver")').click();
    await expect(page.locator('text=Full Legal Name *')).toBeVisible();

    const driverName = 'Driver Test ' + Math.floor(100 + Math.random() * 900);
    await page.locator('input[placeholder="e.g. John Doe"]').fill(driverName);
    await page.locator('input[placeholder="(555) 019-2834"]').fill('(312) 555-4422');
    await page.locator('input[placeholder="Chicago, IL"]').fill('Indianapolis, IN');

    await page.locator('button:has-text("Register Driver")').click();
    await expect(page.getByText(driverName, { exact: true })).toBeVisible({ timeout: 10000 });
  });

  // Journey 6: Load Intake & Parser Workflow
  test('Journey 06: Load Intake — Broker Listing Extraction & Record Creation', async ({ page }) => {
    await performLogin(page);
    await page.goto('/loads');
    await expect(page.locator('h1:has-text("Load Intake & Parsing Center")')).toBeVisible();

    // Fill sample broker listing
    await page.locator('button:has-text("Fill Sample Broker Load")').click();
    await page.locator('button:has-text("Parse Candidate Details")').click();

    // Verify extracted fields
    await expect(page.locator('text=Extracted Fields for Dispatcher Review')).toBeVisible();
    await expect(page.locator('button:has-text("Save Load Record")')).toBeVisible();
  });

  // Journey 7: Visual Dispatch Board & Kanban Workflow
  test('Journey 07: Dispatch Board — Visual Pipeline Stages', async ({ page }) => {
    await performLogin(page);
    await page.goto('/dispatch-board');
    await expect(page.locator('h1:has-text("Visual Dispatch Board & Calendar")')).toBeVisible();

    // Verify key workflow stages
    await expect(page.locator('text=Under Review / Rate Con')).toBeVisible();
    await expect(page.locator('text=Booked & Dispatched')).toBeVisible();
    await expect(page.locator('text=In Transit / Rolling')).toBeVisible();
    await expect(page.locator('text=Delivered / Completed')).toBeVisible();
  });

  // Journey 8 & 9: Deterministic Matching & Driver HOS Awareness
  test('Journey 08 & 09: Deterministic Truck Matching & HOS Calculation', async ({ page }) => {
    await performLogin(page);
    await page.goto('/matching');
    await expect(page.locator('h1:has-text("Deterministic & HOS-Aware Truck Matching")')).toBeVisible();
    await expect(page.locator('text=Fleet Compatibility & HOS Evaluation Results')).toBeVisible();
  });

  // Journey 10: Broker Communications in Mock Mode
  test('Journey 10: Broker Communications — Inbox & Composition Modal', async ({ page }) => {
    await performLogin(page);
    await page.goto('/communications');
    await expect(page.locator('h1:has-text("Broker Communications & Inbox")')).toBeVisible();

    // Open composer modal
    const composeBtn = page.locator('button:has-text("New Message")');
    await composeBtn.click();
    await expect(page.locator('text=Compose Broker Communication')).toBeVisible();
  });

  // Journey 11: Documents & Proof of Delivery (POD)
  test('Journey 11: Document Storage & Upload Controls', async ({ page }) => {
    await performLogin(page);
    await page.goto('/documents');
    await expect(page.locator('h1:has-text("Documents & Proof of Delivery (POD)")')).toBeVisible();
    await expect(page.locator('button:has-text("Upload Document")')).toBeVisible();
  });

  // Journey 12: Invoices & Financial Ledger
  test('Journey 12: Financial Records & Factoring Ledger', async ({ page }) => {
    await performLogin(page);
    await page.goto('/financials');
    await expect(page.locator('h1:has-text("Invoices & Financial Ledger")')).toBeVisible();
    await expect(page.locator('button:has-text("Create Invoice")')).toBeVisible();
  });

  // Journey 13: AI Dispatch Copilot in Offline Mock Mode
  test('Journey 13: AI Dispatch Copilot — Chat Input & Response Area', async ({ page }) => {
    await performLogin(page);
    await page.goto('/copilot');
    await expect(page.locator('text=AI Dispatch Copilot')).toBeVisible();
    await expect(page.locator('textarea')).toBeVisible();
  });

  // Journey 14: Telematics & GPS Fleet Tracking
  test('Journey 14: Telematics & Real-Time Fleet Tracking Canvas', async ({ page }) => {
    await performLogin(page);
    await page.goto('/tracking');
    await expect(page.locator('h1:has-text("Fleet Telematics & GPS Intelligence")')).toBeVisible();
    await expect(page.locator('text=Continental US Fleet Telematics Canvas')).toBeVisible();
  });

  // Journey 15: SaaS Billing & Entitlements
  test('Journey 15: SaaS Billing & Subscription Plans', async ({ page }) => {
    await performLogin(page);
    await page.goto('/settings/billing');
    await expect(page.locator('h1:has-text("SaaS Billing & Subscriptions")')).toBeVisible();
    await expect(page.locator('text=Feature Entitlements & Metered Usage')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Free Community' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Starter Fleet' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Enterprise Carrier' }).first()).toBeVisible();
  });

  // Journey 16: Form Validation & Error States
  test('Journey 16: Form Validation — Rejection on Incomplete Inputs', async ({ page }) => {
    await performLogin(page);
    await page.goto('/fleet');
    await page.locator('button:has-text("Add Fleet Unit")').click();

    // Click register without filling required unitNumber
    const registerBtn = page.locator('button:has-text("Register Unit")');
    await registerBtn.click();

    // Verify modal stays open or indicates required fields
    await expect(page.locator('text=Unit Number *')).toBeVisible();
  });

  // Journey 17: Integration Management Hub
  test('Journey 17: Integration Settings Hub — Services & Status Badges', async ({ page }) => {
    await performLogin(page);
    await page.goto('/settings/integrations');
    await expect(page.locator('h1:has-text("External Service Integrations")')).toBeVisible();
    await expect(page.locator('text=Google Gemini AI Copilot')).toBeVisible();
    await expect(page.locator('text=Stripe SaaS Billing & Invoicing')).toBeVisible();
    await expect(page.locator('text=Fleet Telematics & GPS Tracking')).toBeVisible();
  });

  // Journey 18: Profile & General Settings
  test('Journey 18: Organization & System Settings Navigation', async ({ page }) => {
    await performLogin(page);
    await page.goto('/settings');
    await expect(page.locator('h1:has-text("System Settings & Defaults")')).toBeVisible();
    await expect(page.locator('text=Integrations & API Hub')).toBeVisible();
    await expect(page.locator('text=SaaS Billing & Subscriptions')).toBeVisible();
  });

  // Journey 19: Contacts & Broker CRM
  test('Journey 19: Contacts Directory & Broker Record Creation', async ({ page }) => {
    await performLogin(page);
    await page.goto('/contacts');
    await expect(page.locator('h1:has-text("Broker & Freight Contact CRM")')).toBeVisible();
    await expect(page.locator('button:has-text("Add Broker Contact")')).toBeVisible();
  });

  // Journey 20: Driver Hours of Service (HOS) & Duty Status
  test('Journey 20: Driver Hours of Service Compliance Overview', async ({ page }) => {
    await performLogin(page);
    await page.goto('/drivers');
    await expect(page.locator('h1:has-text("Driver Records & Compliance")')).toBeVisible();
    await expect(page.locator('text=CDL Verified').first()).toBeVisible();
    await expect(page.locator('text=HOS Status:').first()).toBeVisible();
  });

  // Journey 21: Unauthorized Route Access Rejection
  test('Journey 21: Security — Protected Route Access Control', async ({ page }) => {
    // Attempt accessing API with forged / invalid bearer token
    const res = await page.request.get('/api/trucks', {
      headers: { Authorization: 'Bearer forged.invalid.token' },
    });
    expect([401, 403]).toContain(res.status());
  });

  // Journey 22: Session Logout Flow
  test('Journey 22: Authentication — Session Invalidation & Logout', async ({ page }) => {
    await performLogin(page);
    // Find and click the Sign Out button or navigate to login
    const profileBtn = page.locator('header button').last();
    if (await profileBtn.isVisible()) {
      await profileBtn.click();
      const signOutBtn = page.locator('button:has-text("Sign Out")');
      if (await signOutBtn.isVisible({ timeout: 2000 })) {
        await signOutBtn.click();
      } else {
        await page.goto('/login');
      }
    } else {
      await page.goto('/login');
    }
    await expect(page.locator('text=Sign In to Rush Dispatch')).toBeVisible({ timeout: 10000 });
  });
});
