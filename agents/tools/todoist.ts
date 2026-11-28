/**
 * Todoist Tool
 * 
 * Task management with Todoist — view, create, complete, organize tasks and projects.
 * Requires TODOIST_API_KEY to be configured.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';

export default defineTool({
  name: 'todoist',
  description: `Todoist task management — list, create, complete, update tasks. Manage projects and labels. Requires TODOIST_API_KEY to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "tasks", "task", "createTask", "updateTask", "completeTask", "reopenTask", "deleteTask", "projects", "createProject", "labels", "createLabel"',
      required: true,
    },
    taskId: {
      type: 'string',
      description: 'Task ID for operations on specific tasks',
      required: false,
    },
    projectId: {
      type: 'string',
      description: 'Project ID for filtering or creating tasks',
      required: false,
    },
    content: {
      type: 'string',
      description: 'Task content/title',
      required: false,
    },
    description: {
      type: 'string',
      description: 'Task description',
      required: false,
    },
    due: {
      type: 'string',
      description: 'Due date (natural language: "tomorrow", "next monday", or "2025-01-20")',
      required: false,
    },
    priority: {
      type: 'number',
      description: 'Priority: 1 (normal), 2, 3, 4 (urgent)',
      required: false,
    },
    labels: {
      type: 'string',
      description: 'Comma-separated label names',
      required: false,
    },
    name: {
      type: 'string',
      description: 'Name for creating projects or labels',
      required: false,
    },
    color: {
      type: 'string',
      description: 'Color for project/label (e.g., "berry_red", "blue", "green")',
      required: false,
    },
    filter: {
      type: 'string',
      description: 'Filter expression (e.g., "today", "overdue", "@work", "#Inbox")',
      required: false,
    },
  },
  execute: async ({ action, taskId, projectId, content, description, due, priority, labels, name, color, filter }, ctx) => {
    ctx.log(`📋 Todoist: ${action} ${content || taskId || name || ''}`);

    // Permission check
    const permission = await checkPermission('todoist', String(action), ctx);
    if (!permission.allowed) return permission;

    const apiKey = process.env.TODOIST_API_KEY;
    if (!apiKey) {
      return { error: 'Todoist not configured. Add TODOIST_API_KEY to .env.local', action_needed: 'configure_todoist' };
    }

    const headers = {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    };

    const priorityNames: Record<number, string> = { 1: 'Normal', 2: 'Medium', 3: 'High', 4: 'Urgent' };

    switch (action) {
      case 'tasks': {
        let url = 'https://api.todoist.com/rest/v2/tasks';
        const params: string[] = [];
        if (projectId) params.push(`project_id=${projectId}`);
        if (filter) params.push(`filter=${encodeURIComponent(filter as string)}`);
        if (params.length) url += '?' + params.join('&');

        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `Todoist API error: ${res.status}` };
        const tasks = await res.json() as any[];

        return {
          tasks: tasks.map(t => ({
            id: t.id,
            content: t.content,
            description: t.description,
            due: t.due?.string || t.due?.date,
            priority: priorityNames[t.priority] || t.priority,
            labels: t.labels,
            projectId: t.project_id,
            sectionId: t.section_id,
            parentId: t.parent_id,
            url: t.url,
          })),
          count: tasks.length,
        };
      }

      case 'task': {
        if (!taskId) return { error: 'taskId is required for task action' };

        const res = await fetch(`https://api.todoist.com/rest/v2/tasks/${taskId}`, { headers });
        if (!res.ok) return { error: `Task not found: ${res.status}` };
        const t = await res.json() as any;

        return {
          id: t.id,
          content: t.content,
          description: t.description,
          due: t.due?.string || t.due?.date,
          priority: priorityNames[t.priority] || t.priority,
          labels: t.labels,
          projectId: t.project_id,
          sectionId: t.section_id,
          parentId: t.parent_id,
          commentCount: t.comment_count,
          createdAt: t.created_at,
          url: t.url,
        };
      }

      case 'createTask': {
        if (!content) return { error: 'content is required for createTask' };

        const taskData: any = { content };
        if (description) taskData.description = description;
        if (projectId) taskData.project_id = projectId;
        if (due) taskData.due_string = due;
        if (priority) taskData.priority = priority;
        if (labels) taskData.labels = (labels as string).split(',').map(l => l.trim());

        const res = await fetch('https://api.todoist.com/rest/v2/tasks', {
          method: 'POST',
          headers,
          body: JSON.stringify(taskData),
        });
        if (!res.ok) return { error: `Failed to create task: ${res.status}` };
        const task = await res.json() as any;

        ctx.log(`✅ Created task: ${content}`);
        return {
          created: true,
          id: task.id,
          content: task.content,
          due: task.due?.string,
          url: task.url,
          message: `✅ Task created: "${content}"`,
        };
      }

      case 'updateTask': {
        if (!taskId) return { error: 'taskId is required for updateTask' };

        const taskData: any = {};
        if (content) taskData.content = content;
        if (description !== undefined) taskData.description = description;
        if (due) taskData.due_string = due;
        if (priority) taskData.priority = priority;
        if (labels) taskData.labels = (labels as string).split(',').map(l => l.trim());

        if (Object.keys(taskData).length === 0) {
          return { error: 'Provide at least one field to update' };
        }

        const res = await fetch(`https://api.todoist.com/rest/v2/tasks/${taskId}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(taskData),
        });
        if (!res.ok) return { error: `Failed to update task: ${res.status}` };
        const task = await res.json() as any;

        ctx.log(`✅ Updated task: ${task.content}`);
        return {
          updated: true,
          id: task.id,
          content: task.content,
          due: task.due?.string,
          message: `✅ Task updated`,
        };
      }

      case 'completeTask': {
        if (!taskId) return { error: 'taskId is required for completeTask' };

        const res = await fetch(`https://api.todoist.com/rest/v2/tasks/${taskId}/close`, {
          method: 'POST',
          headers,
        });
        if (!res.ok) return { error: `Failed to complete task: ${res.status}` };

        ctx.log(`✅ Completed task`);
        return {
          completed: true,
          taskId,
          message: '✅ Task completed! 🎉',
        };
      }

      case 'reopenTask': {
        if (!taskId) return { error: 'taskId is required for reopenTask' };

        const res = await fetch(`https://api.todoist.com/rest/v2/tasks/${taskId}/reopen`, {
          method: 'POST',
          headers,
        });
        if (!res.ok) return { error: `Failed to reopen task: ${res.status}` };

        return {
          reopened: true,
          taskId,
          message: '↩️ Task reopened',
        };
      }

      case 'deleteTask': {
        if (!taskId) return { error: 'taskId is required for deleteTask' };

        const res = await fetch(`https://api.todoist.com/rest/v2/tasks/${taskId}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) return { error: `Failed to delete task: ${res.status}` };

        ctx.log(`🗑️ Deleted task`);
        return {
          deleted: true,
          taskId,
          message: '✅ Task deleted',
        };
      }

      case 'projects': {
        const res = await fetch('https://api.todoist.com/rest/v2/projects', { headers });
        if (!res.ok) return { error: `Failed to get projects: ${res.status}` };
        const projects = await res.json() as any[];

        return {
          projects: projects.map(p => ({
            id: p.id,
            name: p.name,
            color: p.color,
            parentId: p.parent_id,
            order: p.order,
            isFavorite: p.is_favorite,
            isInboxProject: p.is_inbox_project,
            url: p.url,
          })),
          count: projects.length,
        };
      }

      case 'createProject': {
        if (!name) return { error: 'name is required for createProject' };

        const projectData: any = { name };
        if (color) projectData.color = color;

        const res = await fetch('https://api.todoist.com/rest/v2/projects', {
          method: 'POST',
          headers,
          body: JSON.stringify(projectData),
        });
        if (!res.ok) return { error: `Failed to create project: ${res.status}` };
        const project = await res.json() as any;

        ctx.log(`✅ Created project: ${name}`);
        return {
          created: true,
          id: project.id,
          name: project.name,
          url: project.url,
          message: `📁 Project created: "${name}"`,
        };
      }

      case 'labels': {
        const res = await fetch('https://api.todoist.com/rest/v2/labels', { headers });
        if (!res.ok) return { error: `Failed to get labels: ${res.status}` };
        const labelList = await res.json() as any[];

        return {
          labels: labelList.map(l => ({
            id: l.id,
            name: l.name,
            color: l.color,
            order: l.order,
            isFavorite: l.is_favorite,
          })),
          count: labelList.length,
        };
      }

      case 'createLabel': {
        if (!name) return { error: 'name is required for createLabel' };

        const labelData: any = { name };
        if (color) labelData.color = color;

        const res = await fetch('https://api.todoist.com/rest/v2/labels', {
          method: 'POST',
          headers,
          body: JSON.stringify(labelData),
        });
        if (!res.ok) return { error: `Failed to create label: ${res.status}` };
        const label = await res.json() as any;

        ctx.log(`✅ Created label: ${name}`);
        return {
          created: true,
          id: label.id,
          name: label.name,
          message: `🏷️ Label created: "${name}"`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: tasks, task, createTask, updateTask, completeTask, reopenTask, deleteTask, projects, createProject, labels, createLabel` };
    }
  },
});
