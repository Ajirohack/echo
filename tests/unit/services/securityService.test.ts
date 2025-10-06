import SecurityService from '../../../src/main/services/securityService';

jest.mock('keytar', () => ({
  setPassword: jest.fn().mockResolvedValue(undefined),
  getPassword: jest.fn().mockResolvedValue('mock-key'),
}));

describe('SecurityService', () => {
  let svc: SecurityService;

  beforeEach(() => {
    svc = new SecurityService();
  });

  it('stores and retrieves API key using keytar', async () => {
    await expect(svc.storeApiKey('elevenlabs', 'test-key')).resolves.toBeUndefined();
    const key = await svc.getApiKey('elevenlabs');
    expect(key).toBe('mock-key');
  });

  it('validates known provider keys (network mocked)', async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
    const res = await svc.validateApiKey('elevenlabs', 'any');
    expect(res.valid).toBe(true);
  });
});
