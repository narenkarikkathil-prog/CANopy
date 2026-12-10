import { _electron as electron, expect, test } from '@playwright/test';
import { resolve } from 'node:path';

test('Electron app opens every screen, connects Simulator, adds widget, records CSV, and opens Replay', async () => {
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

    // 1. Connect Simulator on Connection screen
    await window.getByRole('button', { name: 'Connection', exact: true }).click();
    await expect(window.getByRole('heading', { name: 'Adapter Connection' })).toBeVisible();
    const simRow = window.locator('.device-row', { hasText: 'STN2255' });
    await expect(simRow).toBeVisible({ timeout: 10_000 });
    await simRow.getByRole('button', { name: 'Connect' }).click();
    await expect(window.getByText('STN2255 v5.6.5', { exact: true })).toBeVisible({ timeout: 10_000 });

    // 2. Dashboard: enter Edit mode, add a widget, start/stop polling, record CSV briefly
    await window.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await window.getByRole('button', { name: 'Edit', exact: true }).click();
    await window.getByRole('button', { name: 'Widget', exact: true }).click();
    await window.getByRole('button', { name: 'Add to Grid' }).click();
    await window.getByRole('button', { name: 'Done', exact: true }).click();
    await window.getByRole('button', { name: /Start Live/i }).click();
    await window.getByRole('button', { name: 'Record', exact: true }).click();
    await window.waitForTimeout(300);
    await window.getByRole('button', { name: /Stop \(/i }).click();
    await window.getByRole('button', { name: 'Stop Live' }).click();

    // 3. Visit remaining screens: Signals, Diagnostics, Record & Replay, Developer, Settings, Help
    await window.getByRole('button', { name: 'Signals', exact: true }).click();
    await expect(window.getByRole('button', { name: 'Signal Library' })).toBeVisible();

    await window.getByRole('button', { name: 'Diagnostics', exact: true }).click();
    await expect(window.getByRole('heading', { name: 'Vehicle Diagnostics' })).toBeVisible();

    await window.getByRole('button', { name: 'Record & Replay', exact: true }).click();
    await expect(window.getByRole('heading', { name: 'Replay & Analysis', exact: true })).toBeVisible();

    await window.getByRole('button', { name: 'Developer', exact: true }).click();
    await expect(window.getByText('Stream Channel Mapper')).toBeVisible();

    await window.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(window.getByRole('heading', { name: /Appearance & Density/i })).toBeVisible();

    await window.getByRole('button', { name: 'Help', exact: true }).click();
    await expect(window.locator('main')).toBeVisible();

    // 4. Verify Command Palette (Ctrl+K / Meta+K)
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await window.keyboard.press(`${mod}+k`);
    await expect(window.getByRole('dialog', { name: 'Command Palette' })).toBeVisible();
    await window.keyboard.press('Escape');
  } finally {
    await app.close();
  }
});
