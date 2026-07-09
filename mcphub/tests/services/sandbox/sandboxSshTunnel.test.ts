import { getSandboxSshTarget, nextSshTunnelPort } from '../../../src/services/sandbox/sandboxSshTunnel.js';

describe('nextSshTunnelPort', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    delete process.env.SANDBOX_SSH_TUNNEL_PORT_BASE;
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it('returns the base port when nothing is used yet', () => {
    expect(nextSshTunnelPort([])).toBe(2201);
  });

  it('returns the next port after the highest contiguous run', () => {
    expect(nextSshTunnelPort([2201, 2202])).toBe(2203);
  });

  it('fills in a gap freed up lower in the range instead of always growing', () => {
    expect(nextSshTunnelPort([2201, 2203])).toBe(2202);
  });

  it('is not affected by unrelated port numbers below the base', () => {
    expect(nextSshTunnelPort([80, 443])).toBe(2201);
  });

  it('honors SANDBOX_SSH_TUNNEL_PORT_BASE', () => {
    process.env.SANDBOX_SSH_TUNNEL_PORT_BASE = '3000';
    expect(nextSshTunnelPort([])).toBe(3000);
    expect(nextSshTunnelPort([3000])).toBe(3001);
  });
});

describe('getSandboxSshTarget', () => {
  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  afterAll(() => {
    process.env = ORIGINAL_ENV;
  });

  it('returns undefined when no tunnel password is configured', () => {
    delete process.env.SANDBOX_SSH_TUNNEL_PASSWORD;
    expect(getSandboxSshTarget({ sshTunnelPort: 2201 })).toBeUndefined();
  });

  it('returns undefined when the lease has no assigned port', () => {
    process.env.SANDBOX_SSH_TUNNEL_PASSWORD = 'secret';
    expect(getSandboxSshTarget({})).toBeUndefined();
  });

  it('builds the target straight from the lease-assigned port, not an env var mapping', () => {
    process.env.SANDBOX_SSH_TUNNEL_PASSWORD = 'secret';
    process.env.SANDBOX_SSH_TUNNEL_HOST = '192.168.1.4';
    process.env.SANDBOX_SSH_TUNNEL_USER = 'tester';

    expect(getSandboxSshTarget({ sshTunnelPort: 2202 })).toEqual({
      host: '192.168.1.4',
      port: 2202,
      username: 'tester',
      password: 'secret',
    });
  });
});
