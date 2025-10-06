import { test, expect } from '@playwright/test';

test.describe('Settings Management', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('[data-testid="main-interface"]', { timeout: 10000 });

    // Navigate to settings
    await page.click('[data-testid="settings-button"]');
    await page.waitForSelector('[data-testid="settings-panel"]', { timeout: 5000 });
  });

  test('should display all settings sections', async ({ page }) => {
    // Check that all main settings sections are visible
    await expect(page.locator('[data-testid="api-configuration"]')).toBeVisible();
    await expect(page.locator('[data-testid="audio-defaults"]')).toBeVisible();
    await expect(page.locator('[data-testid="provider-defaults"]')).toBeVisible();
    await expect(page.locator('[data-testid="preferences"]')).toBeVisible();
  });

  test('should validate API key input', async ({ page }) => {
    // Navigate to API configuration
    const apiKeyInput = page.locator('[data-testid="api-key-input"]');

    // Test invalid API key
    await apiKeyInput.fill('invalid-key');
    await page.click('[data-testid="validate-key-button"]');

    // Should show validation error
    await expect(page.locator('[data-testid="validation-error"]')).toBeVisible();
    await expect(page.locator('[data-testid="validation-error"]')).toContainText(/invalid|error/i);
  });

  test('should save API key successfully', async ({ page }) => {
    // Mock successful API key validation
    await page.route('**/api/validate/**', (route) => {
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ valid: true }),
      });
    });

    const apiKeyInput = page.locator('[data-testid="api-key-input"]');
    await apiKeyInput.fill('sk-valid-api-key-12345');

    await page.click('[data-testid="validate-key-button"]');

    // Should show success message
    await expect(page.locator('[data-testid="validation-success"]')).toBeVisible();

    // Save the key
    await page.click('[data-testid="save-key-button"]');

    // Should show save confirmation
    await expect(page.locator('[data-testid="save-success"]')).toBeVisible();
  });

  test('should update audio settings', async ({ page }) => {
    // Navigate to audio defaults section
    const voiceSelector = page.locator('[data-testid="default-voice-selector"]');
    const rateSlider = page.locator('[data-testid="playback-rate-slider"]');
    const volumeSlider = page.locator('[data-testid="volume-slider"]');

    // Change voice selection
    await voiceSelector.selectOption({ index: 1 });

    // Adjust playback rate
    await rateSlider.fill('1.2');

    // Adjust volume
    await volumeSlider.fill('0.8');

    // Save settings
    await page.click('[data-testid="save-settings-button"]');

    // Should show save confirmation
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible();
  });

  test('should update provider preferences', async ({ page }) => {
    // Navigate to provider defaults
    const elevenLabsVoice = page.locator('[data-testid="elevenlabs-default-voice"]');
    const huggingFaceModel = page.locator('[data-testid="huggingface-default-model"]');

    // Update ElevenLabs default voice
    await elevenLabsVoice.selectOption({ index: 1 });

    // Update HuggingFace default model
    await huggingFaceModel.selectOption({ index: 1 });

    // Save settings
    await page.click('[data-testid="save-settings-button"]');

    // Should show save confirmation
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible();
  });

  test('should toggle UI preferences', async ({ page }) => {
    // Navigate to preferences section
    const autoSaveToggle = page.locator('[data-testid="auto-save-toggle"]');
    const themeSelector = page.locator('[data-testid="theme-selector"]');
    const languageSelector = page.locator('[data-testid="language-selector"]');

    // Toggle auto-save
    await autoSaveToggle.click();

    // Change theme
    await themeSelector.selectOption('dark');

    // Change language
    await languageSelector.selectOption('es');

    // Save settings
    await page.click('[data-testid="save-settings-button"]');

    // Should show save confirmation
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible();
  });

  test('should reset settings to defaults', async ({ page }) => {
    // Make some changes first
    const voiceSelector = page.locator('[data-testid="default-voice-selector"]');
    await voiceSelector.selectOption({ index: 1 });

    const rateSlider = page.locator('[data-testid="playback-rate-slider"]');
    await rateSlider.fill('1.5');

    // Reset settings
    await page.click('[data-testid="reset-settings-button"]');

    // Should show confirmation dialog
    await expect(page.locator('[data-testid="reset-confirmation"]')).toBeVisible();

    // Confirm reset
    await page.click('[data-testid="confirm-reset-button"]');

    // Should show reset confirmation
    await expect(page.locator('[data-testid="settings-reset"]')).toBeVisible();

    // Settings should be back to defaults
    await expect(voiceSelector).toHaveValue('');
    await expect(rateSlider).toHaveValue('1.0');
  });

  test('should handle settings save errors gracefully', async ({ page }) => {
    // Mock save error
    await page.route('**/api/settings/**', (route) => {
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Failed to save settings' }),
      });
    });

    // Try to save settings
    await page.click('[data-testid="save-settings-button"]');

    // Should show error message
    await expect(page.locator('[data-testid="save-error"]')).toBeVisible();
    await expect(page.locator('[data-testid="save-error"]')).toContainText(/error|failed/i);
  });

  test('should navigate back to main interface', async ({ page }) => {
    // Click back or close button
    await page.click('[data-testid="close-settings-button"]');

    // Should return to main interface
    await expect(page.locator('[data-testid="main-interface"]')).toBeVisible();
    await expect(page.locator('[data-testid="settings-panel"]')).not.toBeVisible();
  });
});
