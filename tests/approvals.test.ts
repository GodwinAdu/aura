/**
 * Steps waiting for the user's OK (lib/approvals.ts): a step Aura may not take on its own is saved
 * instead of dropped, shows as a card, runs as the user's request when approved, runs only once,
 * and can't be approved by Aura itself. Storage is local files in a temp folder.
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

let dir: string;
let cwd: string;
let approvals: typeof import('../lib/approvals');
let tools: typeof import('../lib/brain/tools');
let settings: typeof import('../lib/settings');
let permissions: typeof import('../lib/permissions');

const savedDb = process.env.DATABASE_URL;

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  cwd = process.cwd();
  dir = mkdtempSync(join(tmpdir(), 'aura-approvals-'));
  mkdirSync(join(dir, 'kernova-data'));
  process.chdir(dir);
  approvals = await import('../lib/approvals');
  tools = await import('../lib/brain/tools');
  settings = await import('../lib/settings');
  permissions = await import('../lib/permissions');
  // Aura may work on its own and delete emails when asked, but not delete them on its own
  await settings.updateSettings({ autonomousMode: true, google_deleteEmail: true, google_autoDeleteEmail: false });
});

afterAll(() => {
  process.chdir(cwd);
  rmSync(dir, { recursive: true, force: true });
  if (savedDb === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = savedDb;
});

describe('permissions', () => {
  it('marks "not without asking" refusals as able to wait for an OK', async () => {
    const s = await settings.getSettings();
    const onItsOwn = permissions.decide(s, 'gmail', 'trashMatching', { autonomous: true });
    expect(onItsOwn).toMatchObject({ allowed: false, askFirst: true, label: 'Deleting email' });
    // Turned off entirely: nothing to approve
    const off = permissions.decide({ ...s, google_deleteEmail: false }, 'gmail', 'trashMatching', { autonomous: true });
    expect(off).not.toHaveProperty('askFirst');
  });
});

describe('queueing', () => {
  it('saves the step when Aura works on its own, once', async () => {
    const args = { action: 'trashMatching', query: 'from:deals@shop.test' };
    const first = await tools.runTool('gmail', args, { autonomous: true, trigger: 'email-triage' }) as Record<string, unknown>;
    expect(first.waitingForApproval).toBeTruthy();
    const again = await tools.runTool('gmail', args, { autonomous: true, trigger: 'email-triage' }) as Record<string, unknown>;
    expect(again.waitingForApproval).toBe(first.waitingForApproval);

    const waiting = await approvals.listApprovals('pending');
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ tool: 'gmail', source: 'email-triage', announced: false });
    expect(waiting[0].summary).toBe('Deleting email (trashMatching, query: from:deals@shop.test)');
  });

  it('shows waiting steps as cards in chat and as a list on WhatsApp', async () => {
    const waiting = await approvals.unannouncedApprovals();
    const text = approvals.withApprovalCards('Your inbox is tidy.', waiting);
    expect(text).toBe(`Your inbox is tidy.\n\n[[approval:${waiting[0].id}]]`);
    const wa = approvals.withApprovalList(text, waiting);
    expect(wa).not.toContain('[[approval:');
    expect(wa).toContain('• Deleting email');
    expect(wa).toContain('approve');
  });
});

describe('deciding', () => {
  it("doesn't let Aura approve its own request", async () => {
    const [waiting] = await approvals.listApprovals('pending');
    const result = await tools.runTool('approvals', { action: 'approve', id: waiting.id }, { autonomous: true }) as Record<string, unknown>;
    expect(result.error).toMatch(/Only the user/);
    expect((await approvals.getApproval(waiting.id))?.status).toBe('pending');
  });

  it('runs an approved step as the user’s own request, once', async () => {
    const id = (await approvals.listApprovals('pending'))[0].id;
    const run = vi.fn(async () => ({ trashed: 12 }));
    const { approval } = await approvals.decideApproval(id, 'approve', run);
    expect(run).toHaveBeenCalledWith('gmail', { action: 'trashMatching', query: 'from:deals@shop.test' });
    expect(approval).toMatchObject({ status: 'approved', result: '{"trashed":12}' });

    const twice = await approvals.decideApproval(id, 'approve', run);
    expect(twice.error).toMatch(/already approved/);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('records a step that failed when run, and skips without running', async () => {
    const failing = await approvals.queueApproval({ tool: 'gmail', args: { action: 'deleteMatching', query: 'x' }, summary: 's', reason: 'r', source: 'test' });
    const { approval, error } = await approvals.decideApproval(failing.id, 'approve', async () => ({ error: 'Google is not connected' }));
    expect(approval?.status).toBe('failed');
    expect(error).toBe('Google is not connected');

    const skipped = await approvals.queueApproval({ tool: 'gmail', args: { action: 'batchTrash', ids: ['a'] }, summary: 's', reason: 'r', source: 'test' });
    const run = vi.fn();
    expect((await approvals.decideApproval(skipped.id, 'skip', run)).approval?.status).toBe('skipped');
    expect(run).not.toHaveBeenCalled();
  });

  it('lets old requests lapse', async () => {
    const old = await approvals.queueApproval({ tool: 'gmail', args: { action: 'batchTrash', ids: ['old'] }, summary: 's', reason: 'r', source: 'test' });
    await approvals.updateApproval(old.id, { createdAt: new Date(Date.now() - 8 * 24 * 3_600_000).toISOString() });
    expect((await approvals.getApproval(old.id))?.status).toBe('expired');
  });
});
