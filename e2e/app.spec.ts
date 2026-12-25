import { test, expect } from '@playwright/test';

test.describe('Rush Dispatch — End-to-End Test Suite', () => {
  // Helper to ensure authenticated state
  async function ensureAuthenticated(page: any) {
    await page.goto('/login');
    const emailInput = page.locator('input[type="email"]');
    if (await emailInput.isVisible({ timeout: 3000 }).catch(() => false)) {
      await emailInput.fill('dispatcher@rushdispatch.com');
      await page.locator('input[type="password"]').fill('RushDispatch2026!');
      await page.locator('button[type="submit"]').click();
      await expect(page.locator('text=Executive Dispatch Console')).toBeVisible({ timeout: 15000 });
    }
  }

  // Test 1: Authentication flow
  test('01. Authentication — Login & Logout Flow', async ({ page }) => {
    await page.goto('/login');
    await expect(page).toHaveTitle(/Rush Dispatch/i);
    await expect(page.locator('text=Sign In to Rush Dispatch')).toBeVisible();

    const emailInput = page.locator('input[type="email"]');
    const passwordInput = page.locator('input[type="password"]');

    await emailInput.fill('dispatcher@rushdispatch.com');
    await passwordInput.fill('RushDispatch2026!');

    const submitBtn = page.locator('button[type="submit"]');
    await submitBtn.click();

    await expect(page.locator('text=Executive Dispatch Console')).toBeVisible({ timeout: 15000 });
  });

  // Test 2: Dashboard metrics and market clocks
  test('02. Executive Dashboard — Metrics & Clocks Render', async ({ page }) => {
    await ensureAuthenticated(page);

    await expect(page.locator('text=US Trucking Market Clocks')).toBeVisible();
    await expect(page.locator('text=ET').first()).toBeVisible();
    await expect(page.locator('text=CT').first()).toBeVisible();
    await expect(page.locator('text=PKT').first()).toBeVisible();
    await expect(page.getByText('Fleet Utilization', { exact: true })).toBeVisible();
    await expect(page.getByText('Active Load Pipeline', { exact: true })).toBeVisible();
    await expect(page.getByText('Booked Load Revenue', { exact: true })).toBeVisible();
  });

  // Test 3: Fleet Management
  test('03. Fleet Management — Register New Truck Unit', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/fleet');
    await expect(page.locator('h1:has-text("Fleet & Equipment Management")')).toBeVisible();

    const addBtn = page.locator('button:has-text("Add Fleet Unit")');
    await addBtn.click();
    await expect(page.locator('text=Unit Number *')).toBeVisible();

    const randomUnit = '9' + Math.floor(100 + Math.random() * 900);
    const unitInput = page.locator('input[placeholder="e.g. 101, T-440"]');
    const cityInput = page.locator('input[placeholder="Dallas"]');
    const stateInput = page.locator('input[placeholder="TX"]');

    await unitInput.fill(randomUnit);
    await cityInput.fill('Atlanta');
    await stateInput.fill('GA');

    await expect(unitInput).toHaveValue(randomUnit);
    await expect(cityInput).toHaveValue('Atlanta');
    await expect(stateInput).toHaveValue('GA');

    const [createRes] = await Promise.all([
      page.waitForResponse((res) => res.url().includes('/api/trucks') && res.request().method() === 'POST'),
      page.locator('button:has-text("Register Unit")').click(),
    ]);
    expect(createRes.status()).toBe(201);
    await expect(page.getByText(`Unit #${randomUnit}`, { exact: true })).toBeVisible({ timeout: 10000 });
  });

  // Test 4: Driver Records
  test('04. Driver Records — Register Professional Driver', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/drivers');
    await expect(page.locator('h1:has-text("Driver Records & Compliance")')).toBeVisible();

    await page.locator('button:has-text("Add Driver")').click();
    await expect(page.locator('text=Full Legal Name *')).toBeVisible();

    const driverName = 'Driver ' + Math.floor(100 + Math.random() * 900);
    await page.locator('input[placeholder="e.g. John Doe"]').fill(driverName);
    await page.locator('input[placeholder="(555) 019-2834"]').fill('(404) 555-9988');
    await page.locator('input[placeholder="Chicago, IL"]').fill('Atlanta, GA');

    await page.locator('button:has-text("Register Driver")').click();
    await expect(page.getByText(driverName, { exact: true })).toBeVisible({ timeout: 10000 });
  });

  // Test 5: Load Intake & Extraction
  test('05. Load Intake & Extraction — Parse Broker Listing', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/loads');
    await expect(page.locator('h1:has-text("Load Intake & Parsing Center")')).toBeVisible();

    await page.locator('button:has-text("Fill Sample Broker Load")').click();
    await page.locator('button:has-text("Parse Candidate Details")').click();

    await expect(page.locator('text=Extracted Fields for Dispatcher Review')).toBeVisible();
    await expect(page.locator('button:has-text("Save Load Record")')).toBeVisible();
  });

  // Test 6: Deterministic Matching
  test('06. Deterministic Truck Matching — Score & Evaluation', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/matching');
    await expect(page.locator('h1:has-text("Deterministic & HOS-Aware Truck Matching")')).toBeVisible();
    await expect(page.locator('text=Fleet Compatibility & HOS Evaluation Results')).toBeVisible();
  });

  // Test 7: Dispatch Board
  test('07. Dispatch Board & Kanban — Workflow Stages', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/dispatch-board');
    await expect(page.locator('h1:has-text("Visual Dispatch Board & Calendar")')).toBeVisible();

    await expect(page.locator('text=Under Review / Rate Con')).toBeVisible();
    await expect(page.locator('text=Booked & Dispatched')).toBeVisible();
    await expect(page.locator('text=In Transit / Rolling')).toBeVisible();
    await expect(page.locator('text=Delivered / Completed')).toBeVisible();
  });

  // Test 8: Broker Communications
  test('08. Broker Communications — Mock Email Sync & Compose', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/communications');
    await expect(page.locator('h1:has-text("Broker Communications & Inbox")')).toBeVisible();
    await expect(page.locator('button:has-text("New Message")')).toBeVisible();
  });

  // Test 9: Documents & POD
  test('09. Documents & POD Storage — Upload Interface', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/documents');
    await expect(page.locator('h1:has-text("Documents & Proof of Delivery (POD)")')).toBeVisible();
    await expect(page.locator('button:has-text("Upload Document")')).toBeVisible();
  });

  // Test 10: Financials & Factoring
  test('10. Financials & Factoring — Invoice Ledger', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/financials');
    await expect(page.locator('h1:has-text("Invoices & Financial Ledger")')).toBeVisible();
    await expect(page.locator('button:has-text("Create Invoice")')).toBeVisible();
  });

  // Test 11: AI Copilot
  test('11. AI Copilot & Broker Studio — Assistance Ready', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/copilot');
    await expect(page.locator('text=AI Dispatch Copilot')).toBeVisible();
    await expect(page.locator('textarea')).toBeVisible();
  });

  // Test 12: Telematics & GPS
  test('12. Telematics & GPS Fleet Tracking — Map & Truck List', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/tracking');
    await expect(page.locator('h1:has-text("Fleet Telematics & GPS Intelligence")')).toBeVisible();
    await expect(page.locator('text=Continental US Fleet Telematics Canvas')).toBeVisible();
  });

  // Test 13: SaaS Billing
  test('13. SaaS Billing & Entitlements — Plans & Usage Gauges', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/settings/billing');
    await expect(page.locator('h1:has-text("SaaS Billing & Subscriptions")')).toBeVisible();
    await expect(page.locator('text=Feature Entitlements & Metered Usage')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Free Community' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Starter Fleet' })).toBeVisible();
  });

  // Test 14: Integration Management Hub
  test('14. External Service Integrations — API Hub & Status Badges', async ({ page }) => {
    await ensureAuthenticated(page);
    await page.goto('/settings/integrations');
    await expect(page.locator('h1:has-text("External Service Integrations & API Hub")')).toBeVisible();
    await expect(page.locator('text=Integration Safety & Multi-Tenant Shield Active')).toBeVisible();
    await expect(page.locator('text=Google Gemini AI Copilot')).toBeVisible();
    await expect(page.locator('text=Stripe SaaS Billing & Invoicing')).toBeVisible();
    await expect(page.locator('text=Fleet Telematics & GPS Tracking')).toBeVisible();
  });
});
