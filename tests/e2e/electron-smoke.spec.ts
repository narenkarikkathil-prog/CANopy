import { _electron as electron, expect, test } from '@playwright/test';
import { resolve } from 'node:path';

test('Electron app launches, connects to Simulator, and navigates views', async () => {
  const app = await electron.launch({
    args: [resolve(process.cwd(), '.')],
    env: {
      ...process.env,
      CANOPY_DISABLE_NATIVE_BLE: '1',
    },
  });

  try {
    const window = await app.firstWindow();
    await expect(window).toHaveTitle(/CANopy/i);

    // Navigate to Connection view and connect to STN2255 Simulator
    await window.getByRole('button', { name: 'Connection', exact: true }).click();
    await expect(window.getByRole('heading', { name: 'Adapter Connection' })).toBeVisible();

    const simRow = window.locator('.device-row', { hasText: 'STN2255' });
    await expect(simRow).toBeVisible({ timeout: 10_000 });
    await simRow.getByRole('button', { name: 'Connect' }).click();

    await expect(window.getByText('STN2255 v5.6.5', { exact: true })).toBeVisible({ timeout: 10_000 });

    // Open Command Palette via Ctrl+K (or Meta+K on macOS)
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await window.keyboard.press(`${mod}+k`);
    await expect(window.getByRole('dialog', { name: 'Command Palette' })).toBeVisible();
    await window.getByRole('button', { name: 'Go to Diagnostics (DTC / VIN / UDS)' }).click();
    await expect(window.getByRole('heading', { name: 'Vehicle Diagnostics' })).toBeVisible();
  } finally {
    await app.close();
  }
});
