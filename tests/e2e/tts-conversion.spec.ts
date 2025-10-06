import { test, expect } from '@playwright/test';

test.describe('TTS Conversion Workflow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    // Wait for the app to load
    await page.waitForSelector('[data-testid="main-interface"]', { timeout: 10000 });
  });

  test('should display main interface elements', async ({ page }) => {
    // Check that main UI elements are present
    await expect(page.locator('[data-testid="text-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="convert-button"]')).toBeVisible();
    await expect(page.locator('[data-testid="voice-selector"]')).toBeVisible();
    await expect(page.locator('[data-testid="settings-button"]')).toBeVisible();
  });

  test('should convert text to speech successfully', async ({ page }) => {
    // Enter text to convert
    const textInput = page.locator('[data-testid="text-input"]');
    await textInput.fill('Hello, this is a test of the text-to-speech conversion.');

    // Select a voice (assuming default voice is available)
    const voiceSelector = page.locator('[data-testid="voice-selector"]');
    await voiceSelector.selectOption({ index: 0 });

    // Click convert button
    const convertButton = page.locator('[data-testid="convert-button"]');
    await convertButton.click();

    // Wait for conversion to complete
    await page.waitForSelector('[data-testid="audio-player"]', { timeout: 15000 });

    // Check that audio player is visible
    await expect(page.locator('[data-testid="audio-player"]')).toBeVisible();

    // Check that play button is available
    await expect(page.locator('[data-testid="play-button"]')).toBeVisible();
  });

  test('should handle empty text input gracefully', async ({ page }) => {
    // Try to convert without entering text
    const convertButton = page.locator('[data-testid="convert-button"]');
    await convertButton.click();

    // Should show validation message or disable button
    const errorMessage = page.locator('[data-testid="error-message"]');
    await expect(errorMessage).toBeVisible();
    await expect(errorMessage).toContainText(/text.*required|enter.*text/i);
  });

  test('should show loading state during conversion', async ({ page }) => {
    // Enter text
    const textInput = page.locator('[data-testid="text-input"]');
    await textInput.fill('This is a test for loading state.');

    // Click convert
    const convertButton = page.locator('[data-testid="convert-button"]');
    await convertButton.click();

    // Check for loading indicator
    const loadingIndicator = page.locator('[data-testid="loading-indicator"]');
    await expect(loadingIndicator).toBeVisible();

    // Wait for conversion to complete
    await page.waitForSelector('[data-testid="audio-player"]', { timeout: 15000 });

    // Loading indicator should be hidden
    await expect(loadingIndicator).not.toBeVisible();
  });

  test('should allow playing converted audio', async ({ page }) => {
    // Convert text first
    const textInput = page.locator('[data-testid="text-input"]');
    await textInput.fill('Test audio playback functionality.');

    const convertButton = page.locator('[data-testid="convert-button"]');
    await convertButton.click();

    // Wait for audio player
    await page.waitForSelector('[data-testid="audio-player"]', { timeout: 15000 });

    // Click play button
    const playButton = page.locator('[data-testid="play-button"]');
    await playButton.click();

    // Check that play button changes to pause or shows playing state
    await expect(
      page.locator('[data-testid="pause-button"], [data-testid="playing-indicator"]')
    ).toBeVisible();
  });

  test('should handle conversion errors gracefully', async ({ page }) => {
    // Mock a network error or API failure
    await page.route('**/api/tts/**', (route) => {
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Service unavailable' }),
      });
    });

    // Try to convert text
    const textInput = page.locator('[data-testid="text-input"]');
    await textInput.fill('This should fail.');

    const convertButton = page.locator('[data-testid="convert-button"]');
    await convertButton.click();

    // Should show error message
    const errorMessage = page.locator('[data-testid="error-message"]');
    await expect(errorMessage).toBeVisible();
    await expect(errorMessage).toContainText(/error|failed|unavailable/i);
  });
});
