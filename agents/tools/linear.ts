/**
 * Linear Tool
 * 
 * Issue tracking and project management with Linear.
 * Requires LINEAR_API_KEY to be configured.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';

export default defineTool({
  name: 'linear',
  description: `Linear issue tracking — view, create, update issues, manage projects and cycles. Requires LINEAR_API_KEY to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "issues", "issue", "createIssue", "updateIssue", "projects", "cycles", "teams", "myIssues", "search"',
      required: true,
    },
    issueId: {
      type: 'string',
      description: 'Issue ID or identifier (e.g., "ABC-123")',
      required: false,
    },
    title: {
      type: 'string',
      description: 'Issue title for create/update',
      required: false,
    },
    description: {
      type: 'string',
      description: 'Issue description (Markdown supported)',
      required: false,
    },
    teamId: {
      type: 'string',
      description: 'Team ID for filtering or creating issues',
      required: false,
    },
    projectId: {
      type: 'string',
      description: 'Project ID for filtering or assigning',
      required: false,
    },
    cycleId: {
      type: 'string',
      description: 'Cycle ID for filtering or assigning',
      required: false,
    },
    assigneeId: {
      type: 'string',
      description: 'User ID to assign the issue to',
      required: false,
    },
    priority: {
      type: 'number',
      description: 'Priority: 0 (no priority), 1 (urgent), 2 (high), 3 (medium), 4 (low)',
      required: false,
    },
    stateId: {
      type: 'string',
      description: 'Workflow state ID',
      required: false,
    },
    labelIds: {
      type: 'string',
      description: 'Comma-separated label IDs',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for issues',
      required: false,
    },
    estimate: {
      type: 'number',
      description: 'Estimate points for the issue',
      required: false,
    },
    dueDate: {
      type: 'string',
      description: 'Due date (YYYY-MM-DD)',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 20)',
      required: false,
    },
  },
  execute: async ({ action, issueId, title, description, teamId, projectId, cycleId, assigneeId, priority, stateId, labelIds, query, estimate, dueDate, maxResults }, ctx) => {
    ctx.log(`📋 Linear: ${action} ${issueId || title || query || ''}`);

    // Permission check
    const permission = await checkPermission('linear', String(action), ctx);
    if (!permission.allowed) return permission;

    const apiKey = process.env.LINEAR_API_KEY;
    if (!apiKey) {
      return { error: 'Linear not configured. Add LINEAR_API_KEY to .env.local', action_needed: 'configure_linear' };
    }

    const limit = (maxResults as number) || 20;

    // GraphQL helper
    const graphql = async (query: string, variables?: any) => {
      const res = await fetch('https://api.linear.app/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: apiKey,
        },
        body: JSON.stringify({ query, variables }),
      });
      if (!res.ok) return { error: `Linear API error: ${res.status}` };
      const data = await res.json() as any;
      if (data.errors) return { error: `Linear error: ${data.errors[0]?.message}` };
      return { data: data.data };
    };

    // Priority names
    const priorityNames: Record<number, string> = { 0: 'No priority', 1: 'Urgent', 2: 'High', 3: 'Medium', 4: 'Low' };

    switch (action) {
      case 'issues': {
        const filters: string[] = [];
        if (teamId) filters.push(`team: { id: { eq: "${teamId}" } }`);
        if (projectId) filters.push(`project: { id: { eq: "${projectId}" } }`);
        if (cycleId) filters.push(`cycle: { id: { eq: "${cycleId}" } }`);
        if (assigneeId) filters.push(`assignee: { id: { eq: "${assigneeId}" } }`);

        const filterStr = filters.length ? `filter: { ${filters.join(', ')} }` : '';

        const result = await graphql(`
          query {
            issues(first: ${limit}, ${filterStr}) {
              nodes {
                id
                identifier
                title
                description
                priority
                estimate
                dueDate
                state { id name color }
                assignee { id name email }
                team { id name key }
                project { id name }
                cycle { id name number }
                labels { nodes { id name color } }
                createdAt
                updatedAt
                url
              }
            }
          }
        `);

        if ('error' in result) return result;

        return {
          issues: result.data.issues.nodes.map((i: any) => ({
            id: i.id,
            identifier: i.identifier,
            title: i.title,
            description: i.description?.slice(0, 200),
            priority: priorityNames[i.priority] || i.priority,
            estimate: i.estimate,
            dueDate: i.dueDate,
            state: i.state?.name,
            stateColor: i.state?.color,
            assignee: i.assignee?.name,
            team: i.team?.name,
            project: i.project?.name,
            cycle: i.cycle ? `${i.cycle.name} (#${i.cycle.number})` : null,
            labels: i.labels?.nodes?.map((l: any) => l.name),
            url: i.url,
          })),
          count: result.data.issues.nodes.length,
        };
      }

      case 'myIssues': {
        const result = await graphql(`
          query {
            viewer {
              id
              assignedIssues(first: ${limit}) {
                nodes {
                  id
                  identifier
                  title
                  priority
                  estimate
                  dueDate
                  state { name color }
                  team { name key }
                  project { name }
                  url
                }
              }
            }
          }
        `);

        if ('error' in result) return result;

        return {
          issues: result.data.viewer.assignedIssues.nodes.map((i: any) => ({
            id: i.id,
            identifier: i.identifier,
            title: i.title,
            priority: priorityNames[i.priority] || i.priority,
            estimate: i.estimate,
            dueDate: i.dueDate,
            state: i.state?.name,
            team: i.team?.name,
            project: i.project?.name,
            url: i.url,
          })),
          count: result.data.viewer.assignedIssues.nodes.length,
          message: `You have ${result.data.viewer.assignedIssues.nodes.length} assigned issues.`,
        };
      }

      case 'issue': {
        if (!issueId) return { error: 'issueId is required for issue action' };

        // Try by identifier first, then by ID
        const isIdentifier = /^[A-Z]+-\d+$/.test(issueId as string);
        const queryStr = isIdentifier
          ? `issue(id: "${issueId}")`
          : `issue(id: "${issueId}")`;

        const result = await graphql(`
          query {
            ${queryStr} {
              id
              identifier
              title
              description
              priority
              estimate
              dueDate
              state { id name color }
              assignee { id name email }
              team { id name key }
              project { id name }
              cycle { id name number }
              labels { nodes { id name color } }
              comments { nodes { body user { name } createdAt } }
              createdAt
              updatedAt
              url
            }
          }
        `);

        if ('error' in result) return result;
        if (!result.data.issue) return { error: 'Issue not found' };

        const i = result.data.issue;
        return {
          id: i.id,
          identifier: i.identifier,
          title: i.title,
          description: i.description,
          priority: priorityNames[i.priority] || i.priority,
          estimate: i.estimate,
          dueDate: i.dueDate,
          state: i.state?.name,
          assignee: i.assignee?.name,
          assigneeEmail: i.assignee?.email,
          team: i.team?.name,
          project: i.project?.name,
          cycle: i.cycle ? `${i.cycle.name} (#${i.cycle.number})` : null,
          labels: i.labels?.nodes?.map((l: any) => l.name),
          comments: i.comments?.nodes?.slice(0, 5).map((c: any) => ({
            author: c.user?.name,
            body: c.body?.slice(0, 300),
            createdAt: c.createdAt,
          })),
          createdAt: i.createdAt,
          updatedAt: i.updatedAt,
          url: i.url,
        };
      }

      case 'createIssue': {
        if (!title) return { error: 'title is required for createIssue' };
        if (!teamId) return { error: 'teamId is required for createIssue' };

        const input: any = { title, teamId };
        if (description) input.description = description;
        if (projectId) input.projectId = projectId;
        if (cycleId) input.cycleId = cycleId;
        if (assigneeId) input.assigneeId = assigneeId;
        if (priority !== undefined) input.priority = priority;
        if (stateId) input.stateId = stateId;
        if (labelIds) input.labelIds = (labelIds as string).split(',').map(id => id.trim());
        if (estimate !== undefined) input.estimate = estimate;
        if (dueDate) input.dueDate = dueDate;

        const result = await graphql(`
          mutation($input: IssueCreateInput!) {
            issueCreate(input: $input) {
              success
              issue {
                id
                identifier
                title
                url
              }
            }
          }
        `, { input });

        if ('error' in result) return result;
        if (!result.data.issueCreate.success) return { error: 'Failed to create issue' };

        const issue = result.data.issueCreate.issue;
        ctx.log(`✅ Created issue: ${issue.identifier}`);
        return {
          created: true,
          id: issue.id,
          identifier: issue.identifier,
          title: issue.title,
          url: issue.url,
          message: `✅ Created ${issue.identifier}: ${issue.title}`,
        };
      }

      case 'updateIssue': {
        if (!issueId) return { error: 'issueId is required for updateIssue' };

        const input: any = {};
        if (title) input.title = title;
        if (description !== undefined) input.description = description;
        if (projectId) input.projectId = projectId;
        if (cycleId) input.cycleId = cycleId;
        if (assigneeId) input.assigneeId = assigneeId;
        if (priority !== undefined) input.priority = priority;
        if (stateId) input.stateId = stateId;
        if (labelIds) input.labelIds = (labelIds as string).split(',').map(id => id.trim());
        if (estimate !== undefined) input.estimate = estimate;
        if (dueDate) input.dueDate = dueDate;

        if (Object.keys(input).length === 0) {
          return { error: 'Provide at least one field to update' };
        }

        const result = await graphql(`
          mutation($id: String!, $input: IssueUpdateInput!) {
            issueUpdate(id: $id, input: $input) {
              success
              issue {
                id
                identifier
                title
                state { name }
                url
              }
            }
          }
        `, { id: issueId, input });

        if ('error' in result) return result;
        if (!result.data.issueUpdate.success) return { error: 'Failed to update issue' };

        const issue = result.data.issueUpdate.issue;
        ctx.log(`✅ Updated issue: ${issue.identifier}`);
        return {
          updated: true,
          id: issue.id,
          identifier: issue.identifier,
          title: issue.title,
          state: issue.state?.name,
          url: issue.url,
          message: `✅ Updated ${issue.identifier}`,
        };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        const result = await graphql(`
          query($query: String!) {
            searchIssues(query: $query, first: ${limit}) {
              nodes {
                id
                identifier
                title
                priority
                state { name }
                assignee { name }
                team { name }
                url
              }
            }
          }
        `, { query });

        if ('error' in result) return result;

        return {
          results: result.data.searchIssues.nodes.map((i: any) => ({
            id: i.id,
            identifier: i.identifier,
            title: i.title,
            priority: priorityNames[i.priority] || i.priority,
            state: i.state?.name,
            assignee: i.assignee?.name,
            team: i.team?.name,
            url: i.url,
          })),
          query,
          count: result.data.searchIssues.nodes.length,
        };
      }

      case 'projects': {
        const result = await graphql(`
          query {
            projects(first: ${limit}) {
              nodes {
                id
                name
                description
                state
                progress
                startDate
                targetDate
                lead { name }
                teams { nodes { name } }
                url
              }
            }
          }
        `);

        if ('error' in result) return result;

        return {
          projects: result.data.projects.nodes.map((p: any) => ({
            id: p.id,
            name: p.name,
            description: p.description?.slice(0, 200),
            state: p.state,
            progress: `${Math.round(p.progress * 100)}%`,
            startDate: p.startDate,
            targetDate: p.targetDate,
            lead: p.lead?.name,
            teams: p.teams?.nodes?.map((t: any) => t.name),
            url: p.url,
          })),
          count: result.data.projects.nodes.length,
        };
      }

      case 'cycles': {
        const filters = teamId ? `filter: { team: { id: { eq: "${teamId}" } } }` : '';

        const result = await graphql(`
          query {
            cycles(first: ${limit}, ${filters}) {
              nodes {
                id
                name
                number
                startsAt
                endsAt
                progress
                team { name }
                issues { nodes { id } }
              }
            }
          }
        `);

        if ('error' in result) return result;

        return {
          cycles: result.data.cycles.nodes.map((c: any) => ({
            id: c.id,
            name: c.name,
            number: c.number,
            startsAt: c.startsAt,
            endsAt: c.endsAt,
            progress: `${Math.round(c.progress * 100)}%`,
            team: c.team?.name,
            issueCount: c.issues?.nodes?.length || 0,
          })),
          count: result.data.cycles.nodes.length,
        };
      }

      case 'teams': {
        const result = await graphql(`
          query {
            teams(first: 50) {
              nodes {
                id
                name
                key
                description
                states { nodes { id name color type } }
                labels { nodes { id name color } }
              }
            }
          }
        `);

        if ('error' in result) return result;

        return {
          teams: result.data.teams.nodes.map((t: any) => ({
            id: t.id,
            name: t.name,
            key: t.key,
            description: t.description,
            states: t.states?.nodes?.map((s: any) => ({ id: s.id, name: s.name, type: s.type })),
            labels: t.labels?.nodes?.map((l: any) => ({ id: l.id, name: l.name })),
          })),
          count: result.data.teams.nodes.length,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: issues, issue, createIssue, updateIssue, projects, cycles, teams, myIssues, search` };
    }
  },
});
