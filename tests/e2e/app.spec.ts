import { test, expect } from "@playwright/test";

test.describe("AgriTrade Ledger & Compare QA & E2E", () => {
  test("owner143 full multi-page QA audit (desktop & 360px): zero errors, zero overflow, cart, invoice, PDF, reports & compare", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const serverErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => consoleErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) serverErrors.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("/login");
    await page.getByLabel(/Owner Username or Email/i).fill("owner143");
    await page.getByLabel(/Password/i).fill("Owner143");
    await page.getByRole("button", { name: /^Sign In$/i }).click();

    await page.waitForURL("**/billing");
    await expect(page.getByText(/Kaveri Fresh Agro Mart/i)).toBeVisible();

    // Check every Owner Dashboard route for rendering, zero 500s, and zero horizontal scroll
    for (const route of [
      "/billing",
      "/catalogue",
      "/invoices",
      "/customers",
      "/stock",
      "/reports",
      "/compare",
      "/onboarding",
    ]) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow, `Horizontal overflow detected on ${route}`).toBe(false);
    }

    // Back to /billing for full billing -> PDF flow
    await page.goto("/billing");
    const increaseTomato = page.getByRole("button", { name: /Increase Tomato \(Nattu\)/i });
    await expect(increaseTomato).toBeVisible();
    await increaseTomato.click();

    const generateBtn = page.getByRole("button", { name: /Generate Invoice/i }).first();
    await expect(generateBtn).toBeEnabled();
    await generateBtn.click();

    await expect(page.getByText(/Invoice AT\//i)).toBeVisible({ timeout: 15000 });
    const pdfBtn = page.getByRole("button", { name: /View \/ Download PDF/i });
    await expect(pdfBtn).toBeVisible();
    await pdfBtn.click();

    const iframe = page.locator('iframe[title="Invoice PDF Preview"]');
    await expect(iframe).toBeVisible();
    const src = await iframe.getAttribute("src");
    expect(src).toContain("/api/invoices/");
    expect(src).toContain("token=");

    const pdfRes = await page.request.get(src!);
    expect(pdfRes.status()).toBe(200);
    expect(pdfRes.headers()["content-type"]).toContain("application/pdf");
    await page.getByRole("button", { name: /^Close$/i }).click();

    // Test In-Shop UPI QR collection flow in Billing (desktop & mobile bottom sheet)
    await page.getByRole("button", { name: /Increase Potato/i }).click();
    const visiblePaySelect = page.locator("#bill-status:visible");
    if (!(await visiblePaySelect.isVisible())) {
      await page.locator("button[aria-expanded]").first().click();
    }
    await visiblePaySelect.selectOption("UPI");
    await page.getByRole("button", { name: /Show UPI QR & Generate Bill|UPI QR & Bill/i }).last().click();
    const inShopQrDialog = page.getByRole("dialog", { name: /In-Shop UPI Payment QR/i });
    await expect(inShopQrDialog).toBeVisible();
    await expect(inShopQrDialog.getByRole("img", { name: /In-Shop Store UPI QR Code/i })).toBeVisible();
    await expect(inShopQrDialog.getByText(/msgowrish@sbi/i)).toBeVisible();
    await inShopQrDialog.getByRole("button", { name: /Mark Money Received & Issue Paid Bill/i }).click();
    await expect(page.getByText(/Invoice AT\//i)).toBeVisible({ timeout: 15000 });

    // Verify Reports CSV export returns UTF-8 BOM
    const csvRes = await page.request.get("/api/reports/csv");
    expect(csvRes.status()).toBe(200);
    const csvBuf = await csvRes.body();
    expect(csvBuf.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))).toBe(true);

    // Verify Compare disclaimer + Update Market Prices (Amazon Fresh, Blinkit, BigBasket)
    await page.goto("/compare");
    await page.getByRole("button", { name: /Update Market Prices/i }).click();
    await expect(page.getByText("Amazon Fresh").first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Blinkit").first()).toBeVisible();
    await expect(page.getByText("BigBasket").first()).toBeVisible();
    await expect(
      page.getByText(
        /Prices are indicative, taken from third-party data and may differ at checkout/i,
      ).first(),
    ).toBeVisible();

    expect(serverErrors, `Server 500s: ${serverErrors.join(", ")}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(", ")}`).toEqual([]);
  });

  test("customer portal registration, isolation, and realtime order sync to owner", async ({
    browser,
  }) => {
    const ownerContext = await browser.newContext();
    const customerContext = await browser.newContext();
    const ownerPage = await ownerContext.newPage();
    const customerPage = await customerContext.newPage();

    const custConsoleErrors: string[] = [];
    customerPage.on("console", (msg) => {
      if (msg.type() === "error") custConsoleErrors.push(msg.text());
    });
    customerPage.on("pageerror", (err) => custConsoleErrors.push(err.message));

    // 1. Owner signs in with owner143 / Owner143
    await ownerPage.goto("/login");
    await ownerPage.getByLabel(/Owner Username or Email/i).fill("owner143");
    await ownerPage.getByLabel(/Password/i).fill("Owner143");
    await ownerPage.getByRole("button", { name: /^Sign In$/i }).click();
    await ownerPage.waitForURL("**/billing");

    // 2. Customer creates a new account on Customer Portal
    const uniquePhone = `9${String(Date.now()).slice(-9)}`;
    await customerPage.goto("/login?portal=customer");
    await customerPage.getByRole("button", { name: /Create Account/i }).click();
    await customerPage.getByLabel(/Full Name/i).fill("QA Live Client");
    await customerPage.getByLabel(/Mobile Number/i).fill(uniquePhone);
    await customerPage.getByLabel(/Password/i).fill("ClientPass123");
    await customerPage.getByRole("button", { name: /Create Customer Account/i }).click();

    await customerPage.waitForURL("**/portal");
    await expect(customerPage.getByRole("button", { name: /Cart \(0\)/i })).toBeVisible();

    // 3. Customer is blocked from Owner Dashboard routes
    await customerPage.goto("/billing");
    await customerPage.waitForURL("**/portal");

    // 4. Customer adds Potato -> switches to My Account & Bills -> switches back -> Potato still shows In Cart (not 0)!
    await customerPage.getByRole("button", { name: "Increase Potato", exact: true }).click();
    await expect(customerPage.getByText(/In Cart: 0\.5 kg/i).first()).toBeVisible();
    await customerPage.getByRole("button", { name: "Increase Potato", exact: true }).click();
    await expect(customerPage.getByText(/In Cart: 1 kg/i).first()).toBeVisible();
    await expect(customerPage.getByRole("button", { name: /Cart \(1\)/i })).toBeVisible();

    // Switch tab to My Account & Bills and back to Order Groceries -> cart persists!
    await customerPage.getByRole("navigation").getByRole("button", { name: /My Account & Bills/i }).click();
    await expect(customerPage.getByText(/Account Details/i)).toBeVisible();
    await customerPage.getByRole("navigation").getByRole("button", { name: /Order Groceries/i }).click();
    await expect(customerPage.getByText(/In Cart: 1 kg/i).first()).toBeVisible();

    // Verify Cart Drawer & Remove item button works
    await customerPage.getByRole("button", { name: /Cart \(1\)/i }).click();
    const cartDialog = customerPage.getByRole("dialog", { name: /Your Cart/i });
    await expect(cartDialog).toBeVisible();
    await cartDialog.getByRole("button", { name: /Remove item Potato/i }).click();
    await expect(cartDialog.getByText(/Your cart is empty/i)).toBeVisible();
    await cartDialog.getByRole("button", { name: /Close/i }).click();

    // Verify Product Share button beside Potato in Customer Portal
    await expect(customerPage.getByRole("button", { name: "Share Potato" })).toBeVisible();

    // Re-add Potato, open Proceed to Pay UPI modal with msgowrish@sbi + PhonePe/Google Pay + QR
    await customerPage.getByRole("button", { name: "Increase Potato", exact: true }).click();
    await customerPage.getByRole("button", { name: /Proceed to Pay/i }).last().click();

    const upiDialog = customerPage.getByRole("dialog", { name: /Pay Store via UPI/i });
    await expect(upiDialog).toBeVisible();
    await expect(upiDialog.getByText("msgowrish@sbi")).toBeVisible();
    await expect(upiDialog.getByRole("img", { name: /Store UPI QR Code/i })).toBeVisible();
    await expect(upiDialog.getByRole("button", { name: "PhonePe" })).toBeVisible();
    await expect(upiDialog.getByRole("button", { name: "Google Pay" })).toBeVisible();
    await expect(upiDialog.getByRole("button", { name: "Paytm" })).toBeVisible();

    const uniqueUtr = `41${String(Date.now()).slice(-10)}`;
    await upiDialog.getByRole("button", { name: "PhonePe" }).click();
    await upiDialog.getByLabel(/Your UPI ID/i).fill("client@okaxis");
    await upiDialog.getByLabel(/UPI Ref/i).fill(uniqueUtr);
    await upiDialog.getByRole("button", { name: /I Have Paid via UPI/i }).click();

    await expect(customerPage.getByText(/Payment details submitted/i)).toBeVisible({
      timeout: 10000,
    });
    await expect(customerPage.getByText(/Awaiting Owner Confirmation/i).first()).toBeVisible();

    await expect(ownerPage.getByText(/QA Live Client placed order/i)).toBeVisible({
      timeout: 10000,
    });

    // Owner confirms UPI money received on /invoices -> Customer Portal updates to PAID
    await ownerPage.goto("/invoices");
    const confirmBtn = ownerPage.getByRole("button", { name: /Confirm Received/i }).first();
    await expect(confirmBtn).toBeVisible({ timeout: 10000 });
    await confirmBtn.click();
    await expect(ownerPage.getByText(/marked PAID/i)).toBeVisible({ timeout: 10000 });

    await expect(customerPage.getByText("PAID").first()).toBeVisible({ timeout: 12000 });

    expect(custConsoleErrors, `Customer console errors: ${custConsoleErrors.join(", ")}`).toEqual([]);

    await ownerContext.close();
    await customerContext.close();
  });
});
