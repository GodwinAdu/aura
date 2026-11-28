/**
 * Integration permissions: what Aura may do when you ask, and on its own.
 */

import { describe, it, expect } from 'vitest';
import { DEFAULT_SETTINGS, type Settings } from '../lib/settings';
import { decide, isPowerSetting, loosens } from '../lib/permissions';

const settings = (changes: Record<string, unknown> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...changes });
const asked = { autonomous: false };
const onItsOwn = { autonomous: true, trigger: 'email-monitor' };

describe('when you ask', () => {
  it("needs only the action's permission, not Autonomous mode", () => {
    expect(decide(settings(), 'gmail', 'inbox', asked)).toEqual({ allowed: true });
    expect(decide(settings(), 'gmail', 'send', asked)).toEqual({ allowed: true });
  });

  it('blocks actions whose permission is off, and says which switch to turn on', () => {
    expect(decide(settings(), 'gmail', 'trash', asked)).toMatchObject({
      allowed: false, setting: 'google_deleteEmail', error: expect.stringContaining('"Delete email"'),
    });
    expect(decide(settings({ google_readInbox: false }), 'gmail', 'search', asked)).toMatchObject({ allowed: false, setting: 'google_readInbox' });
  });

  it('needs every listed permission (GitHub issues need write and issue access)', () => {
    expect(decide(settings({ github_writeRepos: true }), 'github', 'createIssue', asked)).toMatchObject({ setting: 'github_manageIssues' });
    expect(decide(settings({ github_writeRepos: true, github_manageIssues: true }), 'github', 'createIssue', asked)).toEqual({ allowed: true });
  });

  it('treats unknown actions as the strictest kind', () => {
    expect(decide(settings(), 'gmail', 'somethingNew', asked)).toMatchObject({ allowed: false, setting: 'google_deleteEmail' });
    expect(decide(settings(), 'calendar', 'wipe', asked)).toMatchObject({ allowed: false, setting: 'google_deleteEvent' });
  });
});

describe('on its own (triggers)', () => {
  it('needs Autonomous mode for everything, even reading', () => {
    expect(decide(settings(), 'gmail', 'newUnread', onItsOwn)).toMatchObject({ allowed: false, setting: 'autonomousMode' });
    expect(decide(settings({ autonomousMode: true }), 'gmail', 'newUnread', onItsOwn)).toEqual({ allowed: true });
  });

  it('needs the "auto" permission to send, organize, or delete', () => {
    const on = settings({ autonomousMode: true, google_archiveEmail: true });
    expect(decide(on, 'gmail', 'reply', onItsOwn)).toMatchObject({ allowed: false, setting: 'google_autoSendEmail' });
    expect(decide(on, 'gmail', 'archive', onItsOwn)).toMatchObject({ allowed: false, setting: 'google_autoArchive' });
    expect(decide({ ...on, google_autoArchive: true }, 'gmail', 'archive', onItsOwn)).toEqual({ allowed: true });
    expect(decide(settings({ autonomousMode: true }), 'calendar', 'create', onItsOwn)).toMatchObject({ setting: 'google_autoCreateEvent' });
  });

  it('still needs the base permission when the auto one is on', () => {
    const on = settings({ autonomousMode: true, google_autoSendEmail: true, google_sendEmail: false });
    expect(decide(on, 'gmail', 'send', onItsOwn)).toMatchObject({ allowed: false, setting: 'google_sendEmail' });
  });
});

describe('older Kernova (no run type)', () => {
  it('keeps the old rule: everything needs Autonomous mode', () => {
    expect(decide(settings(), 'gmail', 'inbox', {})).toMatchObject({ allowed: false, setting: 'autonomousMode' });
    expect(decide(settings({ autonomousMode: true }), 'gmail', 'inbox', {})).toEqual({ allowed: true });
  });
});

describe('power settings', () => {
  it('recognizes settings that give Aura more power', () => {
    expect(isPowerSetting('autonomousMode')).toBe(true);
    expect(isPowerSetting('google_autoSendEmail')).toBe(true);
    expect(isPowerSetting('dailyActionLimit')).toBe(true);
    expect(isPowerSetting('timezone')).toBe(false);
    expect(isPowerSetting('quietModeEnabled')).toBe(false);
  });

  it('lets Aura lower them but not raise them', () => {
    expect(loosens('autonomousMode', false, true)).toBe(true);
    expect(loosens('autonomousMode', true, false)).toBe(false);
    expect(loosens('dailyActionLimit', 50, 500)).toBe(true);
    expect(loosens('dailyActionLimit', 50, 10)).toBe(false);
    expect(loosens('pauseOnLimit', true, false)).toBe(true);
    expect(loosens('confirmDestructive', false, true)).toBe(false);
  });
});
