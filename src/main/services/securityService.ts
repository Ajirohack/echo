export class SecurityService {
  private readonly SERVICE = 'cross-tts';

  async storeApiKey(provider: string, apiKey: string): Promise<void> {
    // Use keytar if available to securely store API keys
    try {
      // Dynamically import to avoid bundling issues in renderer
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const keytar = require('keytar');
      await keytar.setPassword(this.SERVICE, `${provider}_api_key`, apiKey);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to store API key: ${msg}`);
    }
  }

  async getApiKey(provider: string): Promise<string | null> {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const keytar = require('keytar');
      const key = await keytar.getPassword(this.SERVICE, `${provider}_api_key`);
      return key;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to retrieve API key: ${msg}`);
    }
  }

  async validateApiKey(
    provider: string,
    apiKey: string
  ): Promise<{ valid: boolean; message?: string }> {
    const testUrls: Record<string, string> = {
      elevenlabs: 'https://api.elevenlabs.io/v1/voices',
      huggingface: 'https://api-inference.huggingface.co/models',
      groq: 'https://api.groq.com/v1/models',
    };

    const url = testUrls[provider];
    if (!url) return { valid: false, message: 'Unknown provider' };

    const headers: Record<string, string> =
      provider === 'elevenlabs' ? { 'xi-api-key': apiKey } : { Authorization: `Bearer ${apiKey}` };

    try {
      const res = await fetch(url, { method: 'GET', headers });
      if (res.ok) return { valid: true };
      return { valid: false, message: `Validation failed: ${res.status}` };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      return { valid: false, message: `Network error: ${msg}` };
    }
  }
}

export default SecurityService;
