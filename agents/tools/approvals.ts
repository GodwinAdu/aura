import { defineTool } from '@kernova/framework';
import { decideApproval, listApprovals } from '../../lib/approvals';

export default defineTool({
  name: 'approvals',
  description: `Things you wanted to do on your own that wait for the user's OK (deleting emails, adding events, sending messages...). "list" shows what's waiting. Use "approve" or "skip" ONLY when the user clearly says so in this conversation ("yes, do it", "approve", "skip that one"); with several waiting and an unclear answer, ask which.`,
  parameters: {
    action: { type: 'string', description: 'list (default), approve, or skip', required: false, enum: ['list', 'approve', 'skip'] },
    id: { type: 'string', description: 'For approve/skip: the approval id from list', required: false },
  },
  execute: async ({ action, id }, ctx) => {
    const act = action ?? 'list';
    if (act === 'list') {
      const waiting = await listApprovals('pending');
      return {
        waiting: waiting.map(a => ({ id: a.id, what: a.summary, from: a.source, since: a.createdAt })),
        ...(waiting.length === 0 && { note: 'Nothing is waiting for their OK.' }),
      };
    }
    // Only the user decides: an autonomous run can't approve its own requests
    if (ctx.autonomous) return { error: 'Only the user can approve or skip these.' };
    if (!id) return { error: 'id is required: use list first' };

    // Loaded here: the tool runner loads this tool, so a top-level import would be circular
    const { runTool } = await import('../../lib/brain/tools');
    const { approval, error } = await decideApproval(String(id), act === 'approve' ? 'approve' : 'skip', (tool, args) =>
      runTool(tool, args, { autonomous: false, trigger: 'approval', log: ctx.log }));
    if (!approval) return { error };
    ctx.log(`✅ Approval ${approval.id}: ${approval.status}`);
    return { id: approval.id, status: approval.status, what: approval.summary, ...(approval.result && { result: approval.result }), ...(error && { error }) };
  },
});
