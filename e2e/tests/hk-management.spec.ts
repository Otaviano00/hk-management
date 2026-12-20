import { expect, Locator, Page, test } from '@playwright/test';

const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@hkmanagement.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@123';

async function selectOptionContaining(select: Locator, text: string): Promise<void> {
  const option = select.locator('option', { hasText: text }).first();
  await option.waitFor({ state: 'attached', timeout: 15_000 });
  const value = await option.getAttribute('value');
  expect(value).toBeTruthy();
  await select.selectOption(value!);
}

async function login(page: Page, email: string, password: string): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Acesso Interno' })).toBeVisible();
  const emailInput = page.locator('#email');
  const passwordInput = page.locator('#password');
  const submitButton = page.getByRole('button', { name: 'Entrar no sistema' });

  await emailInput.fill(email);
  await passwordInput.fill(password);
  await expect(emailInput).toHaveValue(email);
  await expect(passwordInput).toHaveValue(password);
  await expect(submitButton).toBeEnabled();
  await submitButton.click();
}

test.describe('HK Management E2E Flows', () => {
  test('redirects unauthenticated users to /login, runs full ADMIN & OPERATOR RBAC + quote flow', async ({
    page,
  }) => {
    const uniqueSuffix = Date.now().toString().slice(-5);
    const operatorEmail = `vendedor.${uniqueSuffix}@hkmanagement.com`;
    const perolaName = `Pérola E2E ${uniqueSuffix}`;
    const tercoName = `Terço E2E ${uniqueSuffix}`;
    const customerName = `Cliente E2E ${uniqueSuffix}`;
    const quoteName = `Orçamento E2E ${uniqueSuffix}`;

    // 1. Unauthenticated redirect to /login
    await page.goto('/orcamentos');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Acesso Interno' })).toBeVisible();

    // 2. Login as ADMIN
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await expect(page).toHaveURL(/\/orcamentos$/);

    // Verify all 5 tabs are visible to ADMIN
    for (const tab of ['Orçamentos', 'Produtos', 'Materiais', 'Clientes', 'Usuários']) {
      await expect(page.getByRole('link', { name: tab }).first()).toBeVisible();
    }

    // 3. Create OPERATOR user in Usuários tab
    await page.getByRole('link', { name: 'Usuários' }).first().click();
    await expect(page).toHaveURL(/\/usuarios$/);
    await page.getByRole('button', { name: '+ Novo Usuário' }).click();
    const userModal = page.locator('form');
    await userModal.locator('input[formcontrolname="name"]').fill('Vendedor E2E');
    await userModal.locator('input[formcontrolname="email"]').fill(operatorEmail);
    await userModal.locator('input[formcontrolname="phone"]').fill('(11) 98888-0001');
    await userModal.locator('input[formcontrolname="password"]').fill('Operator@123');
    await userModal.getByRole('button', { name: 'Salvar Usuário' }).click();
    await expect(page.getByText(operatorEmail)).toBeVisible();

    // 4. Create Material in Materiais tab (ADMIN sees cost/expense/profit columns)
    await page.getByRole('link', { name: 'Materiais' }).first().click();
    await expect(page).toHaveURL(/\/materiais$/);
    await expect(page.getByRole('columnheader', { name: 'V. Unitário' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Lucro' })).toBeVisible();

    await page.getByRole('button', { name: '+ Novo Material' }).click();
    const matForm = page.locator('form');
    await matForm.locator('input[formcontrolname="name"]').fill(perolaName);
    await matForm.locator('input[formcontrolname="stockQuantity"]').fill('20');
    await matForm.locator('input[formcontrolname="minStock"]').fill('5');
    await matForm.locator('input[formcontrolname="unitCost"]').fill('0.50');
    await matForm.locator('input[formcontrolname="expenseValue"]').fill('0.15');
    await matForm.locator('input[formcontrolname="profitValue"]').fill('0.35');
    await matForm.getByRole('button', { name: 'Salvar Material' }).click();
    await expect(page.getByText(perolaName)).toBeVisible();

    // 5. Create Product in Produtos tab
    await page.getByRole('link', { name: 'Produtos' }).first().click();
    await expect(page).toHaveURL(/\/produtos$/);
    await page.getByRole('button', { name: '+ Novo Produto' }).click();
    await page.getByPlaceholder('Ex.: Terço Tradicional com Pérolas').fill(tercoName);
    await selectOptionContaining(page.locator('select').first(), perolaName);
    await page.getByRole('button', { name: 'Salvar Produto' }).click();
    await expect(page.getByText(tercoName)).toBeVisible();

    // 6. Create Customer in Clientes tab
    await page.getByRole('link', { name: 'Clientes' }).first().click();
    await expect(page).toHaveURL(/\/clientes$/);
    await page.getByRole('button', { name: '+ Novo Cliente' }).click();
    await page.locator('input[formcontrolname="name"]').fill(customerName);
    await page.locator('input[formcontrolname="phone"]').fill('(11) 97777-4321');
    await page.getByRole('button', { name: 'Salvar Cliente' }).click();
    await expect(page.getByText(customerName)).toBeVisible();

    // 7. Create Quote (1 Terço + 1 Pérola extra), approve and open PDF/WhatsApp page
    await page.getByRole('link', { name: 'Orçamentos' }).first().click();
    await expect(page).toHaveURL(/\/orcamentos$/);
    await page.getByRole('button', { name: '+ Novo Orçamento' }).click();
    await page.getByPlaceholder('Ex.: Terço personalizado - João (7 pérolas)').fill(quoteName);

    await selectOptionContaining(page.locator('select').nth(1), customerName);
    await selectOptionContaining(page.locator('select').nth(2), tercoName);

    await page.getByRole('button', { name: '+ Adicionar Material' }).click();
    await selectOptionContaining(page.locator('select').nth(3), perolaName);

    await page.getByRole('button', { name: 'Salvar Orçamento' }).click();
    await expect(page.getByText(quoteName)).toBeVisible();

    const quoteRow = page.locator('tr', { hasText: quoteName });
    await quoteRow.getByRole('button', { name: 'Aprovar' }).click();
    await expect(quoteRow.getByText('Aprovado')).toBeVisible();

    await quoteRow.getByRole('link', { name: 'PDF / WhatsApp' }).click();
    await expect(page).toHaveURL(/\/imprimir$/);
    await expect(page.getByRole('link', { name: 'Enviar no WhatsApp' })).toHaveAttribute(
      'href',
      /https:\/\/wa\.me\/5511977774321\?text=/,
    );

    // 8. Logout and login as OPERATOR -> verify RBAC restrictions
    await page.getByRole('button', { name: 'Sair do sistema' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await login(page, operatorEmail, 'Operator@123');
    await expect(page).toHaveURL(/\/orcamentos$/);

    // Usuários tab must not be visible and direct navigation must redirect
    await expect(page.getByRole('link', { name: 'Usuários' })).toHaveCount(0);
    await page.goto('/usuarios');
    await expect(page).toHaveURL(/\/orcamentos$/);

    // Materiais tab must NOT show internal costs/profit columns or + Novo Material button
    await page.getByRole('link', { name: 'Materiais' }).first().click();
    await expect(page).toHaveURL(/\/materiais$/);
    await expect(page.getByRole('button', { name: '+ Novo Material' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'V. Unitário' })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Lucro' })).toHaveCount(0);
    await expect(page.getByText(perolaName)).toBeVisible();
  });
});
