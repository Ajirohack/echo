import SecurityService from '../../../src/main/services/securityService';

jest.mock('keytar', () => ({
  setPassword: jest.fn().mockResolvedValue(undefined),
  getPassword: jest.fn().mockResolvedValue(null),
}));

describe('SecurityService edge cases', () => {
  it('getApiKey returns null when missing', async () => {
    const svc = new SecurityService();
    const res = await svc.getApiKey('elevenlabs');
    expect(res).toBeNull();
  });

  it('validateApiKey handles network errors gracefully', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('network down'));
    const svc = new SecurityService();
    const res = await svc.validateApiKey('elevenlabs', 'any');
    expect(res.valid).toBe(false);
  });
});
