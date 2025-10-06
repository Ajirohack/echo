import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test.describe('Accessibility Tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForSelector('[data-testid="main-interface"]', { timeout: 10000 });
  });

  test('should not have any automatically detectable accessibility issues on main page', async ({
    page,
  }) => {
    const accessibilityScanResults = await new AxeBuilder({ page }).analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test('should have proper keyboard navigation', async ({ page }) => {
    // Test tab navigation through main interface elements
    await page.keyboard.press('Tab');
    await expect(page.locator('[data-testid="text-input"]')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('[data-testid="voice-selector"]')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('[data-testid="convert-button"]')).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('[data-testid="settings-button"]')).toBeFocused();
  });

  test('should support keyboard shortcuts', async ({ page }) => {
    // Test Enter key to trigger conversion
    await page.locator('[data-testid="text-input"]').fill('Test keyboard shortcut');
    await page.keyboard.press('Enter');

    // Should trigger conversion (assuming Enter is a shortcut)
    await page.waitForSelector('[data-testid="loading-indicator"], [data-testid="audio-player"]', {
      timeout: 5000,
    });
  });

  test('should have proper ARIA labels and roles', async ({ page }) => {
    // Check main interface elements have proper ARIA attributes
    const textInput = page.locator('[data-testid="text-input"]');
    await expect(textInput).toHaveAttribute('aria-label');

    const convertButton = page.locator('[data-testid="convert-button"]');
    await expect(convertButton).toHaveAttribute('aria-label');

    const voiceSelector = page.locator('[data-testid="voice-selector"]');
    await expect(voiceSelector).toHaveAttribute('aria-label');

    const settingsButton = page.locator('[data-testid="settings-button"]');
    await expect(settingsButton).toHaveAttribute('aria-label');
  });

  test('should have proper focus indicators', async ({ page }) => {
    // Test that focused elements have visible focus indicators
    await page.keyboard.press('Tab');
    const focusedElement = page.locator(':focus');

    // Check that focused element has visible outline or focus styling
    const styles = await focusedElement.evaluate((el) => {
      const computed = window.getComputedStyle(el);
      return {
        outline: computed.outline,
        outlineWidth: computed.outlineWidth,
        boxShadow: computed.boxShadow,
      };
    });

    // Should have some form of focus indicator
    expect(
      styles.outline !== 'none' || styles.outlineWidth !== '0px' || styles.boxShadow !== 'none'
    ).toBeTruthy();
  });

  test('should be accessible with screen reader simulation', async ({ page }) => {
    // Test that important elements have proper text content or labels
    const textInput = page.locator('[data-testid="text-input"]');
    const inputLabel =
      (await textInput.getAttribute('aria-label')) || (await textInput.getAttribute('placeholder'));
    expect(inputLabel).toBeTruthy();

    const convertButton = page.locator('[data-testid="convert-button"]');
    const buttonText =
      (await convertButton.textContent()) || (await convertButton.getAttribute('aria-label'));
    expect(buttonText).toBeTruthy();
  });

  test('should not have accessibility issues in settings panel', async ({ page }) => {
    // Navigate to settings
    await page.click('[data-testid="settings-button"]');
    await page.waitForSelector('[data-testid="settings-panel"]', { timeout: 5000 });

    // Run accessibility scan on settings panel
    const accessibilityScanResults = await new AxeBuilder({ page })
      .include('[data-testid="settings-panel"]')
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);
  });

  test('should support high contrast mode', async ({ page }) => {
    // Simulate high contrast mode by checking if elements are still visible
    await page.emulateMedia({ colorScheme: 'dark' });

    // Check that main elements are still visible
    await expect(page.locator('[data-testid="text-input"]')).toBeVisible();
    await expect(page.locator('[data-testid="convert-button"]')).toBeVisible();
    await expect(page.locator('[data-testid="voice-selector"]')).toBeVisible();
  });

  test('should handle reduced motion preferences', async ({ page }) => {
    // Simulate reduced motion preference
    await page.emulateMedia({ reducedMotion: 'reduce' });

    // Trigger an action that might have animations
    await page.locator('[data-testid="text-input"]').fill('Test reduced motion');
    await page.click('[data-testid="convert-button"]');

    // Check that the interface still functions properly
    await page.waitForSelector('[data-testid="loading-indicator"], [data-testid="audio-player"]', {
      timeout: 10000,
    });
  });

  test('should have proper heading structure', async ({ page }) => {
    // Check that headings follow proper hierarchy
    const headings = await page.locator('h1, h2, h3, h4, h5, h6').all();

    if (headings.length > 0) {
      // First heading should be h1
      const firstHeading = headings[0];
      const tagName = await firstHeading.evaluate((el) => el.tagName.toLowerCase());
      expect(tagName).toBe('h1');
    }
  });

  test('should provide error messages in accessible format', async ({ page }) => {
    // Trigger an error condition
    await page.click('[data-testid="convert-button"]'); // Convert without text

    // Check that error message is accessible
    const errorMessage = page.locator('[data-testid="error-message"]');
    if (await errorMessage.isVisible()) {
      // Error should have proper ARIA attributes
      const ariaLive = await errorMessage.getAttribute('aria-live');
      const role = await errorMessage.getAttribute('role');

      expect(ariaLive === 'polite' || ariaLive === 'assertive' || role === 'alert').toBeTruthy();
    }
  });
});
