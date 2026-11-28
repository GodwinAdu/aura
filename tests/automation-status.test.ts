/**
 * "What Aura does on its own": each trigger's schedule, status, and next run, in plain words.
 */

import { describe, it, expect } from 'vitest';
import { describeAutomation, formatMinutes, sortAutomations } from '../lib/automation-status';
import { DEFAULT_SETTINGS, type Settings } from '../lib/settings';

const settings = (extra: Record<string, unknown> = {}) =>
  ({ ...DEFAULT_SETTINGS, timezone: 'Africa/Accra', autonomousMode: true, morningBriefing: '07:00', ...extra }) as Settings;
const now = new Date('2026-11-05T06:30:00Z'); // Thursday, 06:30 in Accra
const ctx = { now, googleConnected: true };

describe('describeAutomation', () => {
  it('describes a daily trigger and when it runs next', () => {
    const briefing = { trigger: 'morning-briefing', dailyAt: 'morningBriefing' };
    expect(describeAutomation(briefing, settings(), {}, ctx)).toMatchObject({
      label: 'Morning briefing', schedule: 'Daily at 07:00', status: 'on', next: 'Next: today at 07:00', lastRunAt: null,
    });
    // Already ran today
    expect(describeAutomation(briefing, settings(), { lastDay: '2026-11-05' }, ctx).next).toBe('Next: tomorrow at 07:00');
    // In its window and not run yet
    expect(describeAutomation(briefing, settings(), {}, { ...ctx, now: new Date('2026-11-05T07:20:00Z') }).next).toBe('Next: any minute now');
    // Older runs only saved the day
    expect(describeAutomation(briefing, settings(), { lastDay: '2026-11-04' }, ctx).lastRunDay).toBe('2026-11-04');
  });

  it('names the day for weekly triggers', () => {
    const weekly = { trigger: 'weekly-summary', dailyAt: '18:00', weekday: 0 };
    expect(describeAutomation(weekly, settings(), {}, ctx)).toMatchObject({ schedule: 'Sundays at 18:00', next: 'Next: Sunday at 18:00' });
  });

  it('says when a repeating trigger checks next, in local time', () => {
    const monitor = { trigger: 'email-monitor', everyMinutes: 5, autonomy: true, newMail: true };
    const info = describeAutomation(monitor, settings(), { lastCheckAt: '2026-11-05T06:28:00Z' }, ctx);
    expect(info).toMatchObject({
      schedule: 'Every 5 minutes, when there\'s new email', next: 'Next check around 06:33', conditional: true,
    });
    expect(describeAutomation(monitor, settings(), {}, ctx).next).toBe('Next check about 5 minutes after Aura starts');
    const proactive = { trigger: 'proactive-check', everyMinutes: 720 };
    expect(describeAutomation(proactive, settings(), { lastCheckAt: '2026-11-05T01:00:00Z' }, ctx).next).toBe('Next: around 13:00');
    expect(describeAutomation(proactive, settings(), { lastCheckAt: '2026-11-04T18:00:00Z' }, ctx).next).toBe('Next: any minute now');
    expect(describeAutomation(proactive, settings(), { lastCheckAt: '2026-11-05T14:00:00Z' }, ctx).next).toBe('Next: tomorrow around 02:00');
    expect(describeAutomation({ trigger: 'context-bridge', everyMinutes: 60 }, settings(), {}, ctx).schedule).toBe('Every hour');
  });

  it("explains why something won't run", () => {
    const digest = { trigger: 'email-digest', everyMinutes: 360, autonomy: true, newMail: true, quiet: true };
    expect(describeAutomation(digest, settings({ emailDigestEnabled: false }), {}, ctx)).toMatchObject({ status: 'off', note: 'Turned off in Settings' });
    expect(describeAutomation(digest, settings({ autonomousMode: false }), {}, ctx)).toMatchObject({ status: 'paused', note: 'Needs Autonomous mode (Settings)' });
    expect(describeAutomation(digest, settings(), {}, { now, googleConnected: false })).toMatchObject({ status: 'paused', note: 'Connect Google in Settings' });
    expect(describeAutomation(digest, settings({ quietModeEnabled: true }), {}, ctx)).toMatchObject({ status: 'on', note: 'Not during quiet hours (23:00–07:00)' });
    expect(describeAutomation({ trigger: 'morning-briefing', dailyAt: 'morningBriefing' }, settings({ morningBriefing: '' }), {}, ctx))
      .toMatchObject({ status: 'paused', note: 'Set a time for it in Settings' });
  });

  it('lists running automations first', () => {
    const list = [
      describeAutomation({ trigger: 'email-digest', everyMinutes: 360 }, settings({ emailDigestEnabled: false }), {}, ctx),
      describeAutomation({ trigger: 'calendar-prep', everyMinutes: 15, upcomingWithinMinutes: 90 }, settings(), {}, { now, googleConnected: false }),
      describeAutomation({ trigger: 'proactive-check', everyMinutes: 720 }, settings(), {}, ctx),
    ];
    expect(sortAutomations(list).map(a => a.status)).toEqual(['on', 'paused', 'off']);
  });

  it('formats intervals', () => {
    expect([formatMinutes(5), formatMinutes(60), formatMinutes(360), formatMinutes(90)]).toEqual(['5 minutes', '1 hour', '6 hours', '90 minutes']);
  });
});
