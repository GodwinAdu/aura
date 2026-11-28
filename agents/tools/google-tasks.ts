/**
 * Google Tasks Tool
 * 
 * Full Google Tasks management — view, create, complete, and organize tasks.
 * Integrates naturally with Google Calendar for a complete productivity system.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getValidGoogleToken, loadGoogleTokens, missingGoogleFeature } from '../../lib/google';

export default defineTool({
  name: 'google-tasks',
  description: `Full Google Tasks management — list, create, update, complete, delete tasks and task lists. Works with Google Calendar for due dates.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "lists", "tasks", "get", "create", "update", "complete", "uncomplete", "delete", "move", "createList", "deleteList", "clear"',
      required: true,
    },
    listId: {
      type: 'string',
      description: 'Task list ID (default: "@default" for primary list)',
      required: false,
    },
    taskId: {
      type: 'string',
      description: 'Task ID for operations on specific tasks',
      required: false,
    },
    title: {
      type: 'string',
      description: 'Task or list title',
      required: true,
    },
    notes: {
      type: 'string',
      description: 'Task notes/description',
      required: false,
    },
    due: {
      type: 'string',
      description: 'Due date (ISO format or natural language: "tomorrow", "next monday", "2025-01-20")',
      required: false,
    },
    parent: {
      type: 'string',
      description: 'Parent task ID for creating subtasks',
      required: false,
    },
    previous: {
      type: 'string',
      description: 'Previous sibling task ID for ordering',
      required: false,
    },
    showCompleted: {
      type: 'boolean',
      description: 'Include completed tasks in list (default: false)',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 20)',
      required: false,
    },
  },
  execute: async ({ action, listId, taskId, title, notes, due, parent, previous, showCompleted, maxResults }, ctx) => {
    ctx.log(`✅ Tasks: ${action} ${title || taskId || ''}`);

    // Permission check
    const permission = await checkPermission('tasks', String(action), ctx);
    if (!permission.allowed) return permission;

    // Load tokens
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    }

    // Google must have allowed this feature (it's asked for separately)

    const notAllowed = missingGoogleFeature(tokens, 'tasks');

    if (notAllowed) return notAllowed;


    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const limit = (maxResults as number) || 20;
    const targetList = (listId as string) || '@default';

    // Parse natural language dates
    const parseDate = (dateStr: string): string => {
      const lower = dateStr.toLowerCase();
      const now = new Date();
      
      if (lower === 'today') {
        return now.toISOString().split('T')[0] + 'T00:00:00.000Z';
      }
      if (lower === 'tomorrow') {
        now.setDate(now.getDate() + 1);
        return now.toISOString().split('T')[0] + 'T00:00:00.000Z';
      }
      if (lower.startsWith('next ')) {
        const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
        const targetDay = days.indexOf(lower.replace('next ', ''));
        if (targetDay !== -1) {
          const currentDay = now.getDay();
          const daysUntil = ((targetDay - currentDay + 7) % 7) || 7;
          now.setDate(now.getDate() + daysUntil);
          return now.toISOString().split('T')[0] + 'T00:00:00.000Z';
        }
      }
      if (lower.includes('days') || lower.includes('week')) {
        const match = lower.match(/(\d+)\s*(day|week)/);
        if (match) {
          const num = parseInt(match[1]);
          const unit = match[2];
          now.setDate(now.getDate() + (unit === 'week' ? num * 7 : num));
          return now.toISOString().split('T')[0] + 'T00:00:00.000Z';
        }
      }
      
      // Try parsing as ISO date
      const parsed = new Date(dateStr);
      if (!isNaN(parsed.getTime())) {
        return parsed.toISOString();
      }
      
      return dateStr;
    };

    switch (action) {
      case 'lists': {
        const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', { headers });
        if (!res.ok) return { error: `Tasks API error: ${res.status}` };
        const data = await res.json() as any;

        return {
          lists: (data.items || []).map((l: any) => ({
            id: l.id,
            title: l.title,
            updated: l.updated,
          })),
          count: data.items?.length || 0,
          message: `Found ${data.items?.length || 0} task lists.`,
        };
      }

      case 'tasks': {
        let url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks?maxResults=${limit}`;
        if (!showCompleted) {
          url += '&showCompleted=false';
        }
        url += '&showHidden=true';

        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `Failed to get tasks: ${res.status}` };
        const data = await res.json() as any;

        const tasks = (data.items || []).map((t: any) => ({
          id: t.id,
          title: t.title,
          notes: t.notes,
          due: t.due,
          completed: t.status === 'completed',
          completedAt: t.completed,
          parent: t.parent,
          position: t.position,
          updated: t.updated,
        }));

        // Organize by parent (subtasks under their parents)
        const topLevel = tasks.filter((t: any) => !t.parent);
        const subtasks = tasks.filter((t: any) => t.parent);

        return {
          tasks: topLevel.map((t: any) => ({
            ...t,
            subtasks: subtasks.filter((s: any) => s.parent === t.id),
          })),
          count: tasks.length,
          listId: targetList,
        };
      }

      case 'get': {
        if (!taskId) return { error: 'taskId is required for get action' };

        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}`, { headers });
        if (!res.ok) return { error: `Task not found: ${res.status}` };
        const task = await res.json() as any;

        return {
          id: task.id,
          title: task.title,
          notes: task.notes,
          due: task.due,
          completed: task.status === 'completed',
          completedAt: task.completed,
          parent: task.parent,
          links: task.links,
          updated: task.updated,
        };
      }

      case 'create': {
        if (!title) return { error: 'title is required for create action' };

        const taskData: any = { title };
        if (notes) taskData.notes = notes;
        if (due) taskData.due = parseDate(due as string);

        let url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks`;
        if (parent) url += `?parent=${encodeURIComponent(parent as string)}`;
        if (previous) url += `${parent ? '&' : '?'}previous=${encodeURIComponent(previous as string)}`;

        const res = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(taskData),
        });
        if (!res.ok) return { error: `Failed to create task: ${res.status} ${await res.text()}` };
        const task = await res.json() as any;

        ctx.log(`✅ Created task: ${title}`);
        return {
          created: true,
          id: task.id,
          title: task.title,
          due: task.due,
          message: `✅ Task created: "${title}"${due ? ` (due: ${due})` : ''}`,
        };
      }

      case 'update': {
        if (!taskId) return { error: 'taskId is required for update action' };

        // Get existing task
        const getRes = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}`, { headers });
        if (!getRes.ok) return { error: `Task not found: ${getRes.status}` };
        const existing = await getRes.json() as any;

        // Apply updates
        if (title) existing.title = title;
        if (notes !== undefined) existing.notes = notes || '';
        if (due) existing.due = parseDate(due as string);

        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(existing),
        });
        if (!res.ok) return { error: `Failed to update task: ${res.status}` };
        const updated = await res.json() as any;

        ctx.log(`✅ Updated task: ${updated.title}`);
        return {
          updated: true,
          id: updated.id,
          title: updated.title,
          due: updated.due,
          message: `✅ Task updated: "${updated.title}"`,
        };
      }

      case 'complete': {
        if (!taskId) return { error: 'taskId is required for complete action' };

        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: 'completed' }),
        });
        if (!res.ok) return { error: `Failed to complete task: ${res.status}` };
        const task = await res.json() as any;

        ctx.log(`✅ Completed: ${task.title}`);
        return {
          completed: true,
          id: task.id,
          title: task.title,
          message: `✅ Completed: "${task.title}" 🎉`,
        };
      }

      case 'uncomplete': {
        if (!taskId) return { error: 'taskId is required for uncomplete action' };

        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify({ status: 'needsAction', completed: null }),
        });
        if (!res.ok) return { error: `Failed to uncomplete task: ${res.status}` };
        const task = await res.json() as any;

        return {
          uncompleted: true,
          id: task.id,
          title: task.title,
          message: `↩️ Reopened: "${task.title}"`,
        };
      }

      case 'delete': {
        if (!taskId) return { error: 'taskId is required for delete action' };

        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) return { error: `Failed to delete task: ${res.status}` };

        ctx.log(`🗑️ Deleted task`);
        return { deleted: true, taskId, message: '✅ Task deleted.' };
      }

      case 'move': {
        if (!taskId) return { error: 'taskId is required for move action' };

        let url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/tasks/${taskId}/move`;
        const params: string[] = [];
        if (parent) params.push(`parent=${encodeURIComponent(parent as string)}`);
        if (previous) params.push(`previous=${encodeURIComponent(previous as string)}`);
        if (params.length) url += '?' + params.join('&');

        const res = await fetch(url, { method: 'POST', headers });
        if (!res.ok) return { error: `Failed to move task: ${res.status}` };
        const task = await res.json() as any;

        return {
          moved: true,
          id: task.id,
          title: task.title,
          parent: task.parent,
          message: `✅ Task moved.`,
        };
      }

      case 'createList': {
        if (!title) return { error: 'title is required for createList action' };

        const res = await fetch('https://tasks.googleapis.com/tasks/v1/users/@me/lists', {
          method: 'POST',
          headers,
          body: JSON.stringify({ title }),
        });
        if (!res.ok) return { error: `Failed to create list: ${res.status}` };
        const list = await res.json() as any;

        ctx.log(`✅ Created task list: ${title}`);
        return {
          created: true,
          id: list.id,
          title: list.title,
          message: `📋 Created list: "${title}"`,
        };
      }

      case 'deleteList': {
        const deleteListId = listId || taskId; // Allow taskId as alias
        if (!deleteListId) return { error: 'listId is required for deleteList action' };
        if (deleteListId === '@default') return { error: 'Cannot delete the default task list' };

        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/users/@me/lists/${encodeURIComponent(deleteListId as string)}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) return { error: `Failed to delete list: ${res.status}` };

        return { deleted: true, listId: deleteListId, message: '✅ Task list deleted.' };
      }

      case 'clear': {
        // Clear all completed tasks from a list
        const res = await fetch(`https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(targetList)}/clear`, {
          method: 'POST',
          headers,
        });
        if (!res.ok) return { error: `Failed to clear completed tasks: ${res.status}` };

        ctx.log(`🧹 Cleared completed tasks`);
        return { cleared: true, listId: targetList, message: '✅ Cleared all completed tasks from the list.' };
      }

      default:
        return { error: `Unknown action: "${action}". Available: lists, tasks, get, create, update, complete, uncomplete, delete, move, createList, deleteList, clear` };
    }
  },
});
