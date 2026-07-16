import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'github',
  description: `Full GitHub management — repos, issues, pull requests, code search, notifications, commits, and profile. Requires GITHUB_TOKEN to be configured.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "repos", "issues", "pullRequests", "createIssue", "createPR", "searchCode", "notifications", "star", "profile", "commits"',
      required: true,
    },
    owner: {
      type: 'string',
      description: 'Repository owner (username or org)',
      required: false,
    },
    repo: {
      type: 'string',
      description: 'Repository name',
      required: false,
    },
    title: {
      type: 'string',
      description: 'Title for issue or PR',
      required: false,
    },
    body: {
      type: 'string',
      description: 'Body/description for issue or PR',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query for code search',
      required: false,
    },
    state: {
      type: 'string',
      description: 'Filter by state: "open", "closed", "all" (default: "open")',
      required: false,
    },
    labels: {
      type: 'string',
      description: 'Comma-separated labels for filtering or creating issues',
      required: false,
    },
    assignees: {
      type: 'string',
      description: 'Comma-separated assignees for creating issues',
      required: false,
    },
    branch: {
      type: 'string',
      description: 'Branch name (head branch for PRs, or branch for commits)',
      required: false,
    },
    baseBranch: {
      type: 'string',
      description: 'Base branch for pull requests (default: "main")',
      required: false,
    },
    issueNumber: {
      type: 'number',
      description: 'Issue number for specific issue operations',
      required: false,
    },
    prNumber: {
      type: 'number',
      description: 'Pull request number for specific PR operations',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 10)',
      required: false,
    },
  },
  execute: async ({ action, owner, repo, title, body, query, state, labels, assignees, branch, baseBranch, issueNumber, prNumber, maxResults }, ctx) => {
    ctx.log(`🐙 GitHub: ${action} ${owner || ''}/${repo || ''}`);

    // ─── Permission Check ─────────────────────────────────────────────
    try {
      const settingsRes = await fetch('http://localhost:3000/api/settings', { signal: AbortSignal.timeout(2000) });
      if (settingsRes.ok) {
        const settings = await settingsRes.json() as any;

        const readActions = ['repos', 'issues', 'pullRequests', 'searchCode', 'notifications', 'profile', 'commits'];
        const writeActions = ['createIssue', 'createPR', 'star'];

        if (readActions.includes(action as string) && settings.github_readRepos === false) {
          return { error: 'Reading GitHub repos is disabled in settings.', blocked: true };
        }
        if (writeActions.includes(action as string) && settings.github_writeRepos === false) {
          return { error: 'Writing to GitHub repos is disabled in settings.', blocked: true };
        }
        if (['createIssue'].includes(action as string) && settings.github_manageIssues === false) {
          return { error: 'Managing GitHub issues is disabled in settings.', blocked: true };
        }
      }
    } catch { /* Settings unavailable — allow by default */ }

    // ─── Auth Check ───────────────────────────────────────────────────
    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      return { error: 'GitHub not configured. Add GITHUB_TOKEN to .env.local file.', action_needed: 'configure_github' };
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const limit = (maxResults as number) || 10;

    // ─── Actions ──────────────────────────────────────────────────────

    switch (action) {
      case 'repos': {
        const res = await fetch(`https://api.github.com/user/repos?sort=updated&per_page=${limit}`, { headers });
        if (!res.ok) return { error: `GitHub API error: ${res.status} ${await res.text()}` };
        const repos = await res.json() as any[];
        return {
          repos: repos.map(r => ({
            name: r.full_name,
            description: r.description,
            language: r.language,
            stars: r.stargazers_count,
            forks: r.forks_count,
            updatedAt: r.updated_at,
            isPrivate: r.private,
            url: r.html_url,
          })),
          count: repos.length,
          message: `Found ${repos.length} repositories.`,
        };
      }

      case 'issues': {
        if (!owner || !repo) return { error: 'owner and repo are required for issues action' };
        const issueState = (state as string) || 'open';
        let url = `https://api.github.com/repos/${owner}/${repo}/issues?state=${issueState}&per_page=${limit}`;
        if (labels) url += `&labels=${encodeURIComponent(labels as string)}`;

        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `GitHub API error: ${res.status}` };
        const issues = await res.json() as any[];
        return {
          issues: issues.map(i => ({
            number: i.number,
            title: i.title,
            state: i.state,
            author: i.user?.login,
            labels: i.labels?.map((l: any) => l.name),
            assignees: i.assignees?.map((a: any) => a.login),
            createdAt: i.created_at,
            updatedAt: i.updated_at,
            comments: i.comments,
            url: i.html_url,
          })),
          count: issues.length,
          message: `Found ${issues.length} ${issueState} issues in ${owner}/${repo}.`,
        };
      }

      case 'pullRequests': {
        if (!owner || !repo) return { error: 'owner and repo are required for pullRequests action' };
        const prState = (state as string) || 'open';
        const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls?state=${prState}&per_page=${limit}`, { headers });
        if (!res.ok) return { error: `GitHub API error: ${res.status}` };
        const prs = await res.json() as any[];
        return {
          pullRequests: prs.map(p => ({
            number: p.number,
            title: p.title,
            state: p.state,
            author: p.user?.login,
            branch: p.head?.ref,
            baseBranch: p.base?.ref,
            createdAt: p.created_at,
            updatedAt: p.updated_at,
            mergeable: p.mergeable,
            url: p.html_url,
          })),
          count: prs.length,
          message: `Found ${prs.length} ${prState} pull requests in ${owner}/${repo}.`,
        };
      }

      case 'createIssue': {
        if (!owner || !repo) return { error: 'owner and repo are required for createIssue' };
        if (!title) return { error: 'title is required for createIssue' };

        const payload: any = { title, body: body || '' };
        if (labels) payload.labels = (labels as string).split(',').map(l => l.trim());
        if (assignees) payload.assignees = (assignees as string).split(',').map(a => a.trim());

        const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/issues`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return { error: `Failed to create issue: ${res.status} ${await res.text()}` };
        const issue = await res.json() as any;
        return {
          created: true,
          number: issue.number,
          title: issue.title,
          url: issue.html_url,
          message: `✅ Issue #${issue.number} created: "${issue.title}"`,
        };
      }

      case 'createPR': {
        if (!owner || !repo) return { error: 'owner and repo are required for createPR' };
        if (!title) return { error: 'title is required for createPR' };
        if (!branch) return { error: 'branch (head) is required for createPR' };

        const payload = {
          title,
          body: body || '',
          head: branch,
          base: (baseBranch as string) || 'main',
        };

        const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) return { error: `Failed to create PR: ${res.status} ${await res.text()}` };
        const pr = await res.json() as any;
        return {
          created: true,
          number: pr.number,
          title: pr.title,
          url: pr.html_url,
          message: `✅ PR #${pr.number} created: "${pr.title}"`,
        };
      }

      case 'searchCode': {
        if (!query) return { error: 'query is required for searchCode action' };
        const res = await fetch(`https://api.github.com/search/code?q=${encodeURIComponent(query as string)}&per_page=${limit}`, { headers });
        if (!res.ok) return { error: `GitHub search failed: ${res.status}` };
        const data = await res.json() as any;
        return {
          results: data.items?.map((item: any) => ({
            name: item.name,
            path: item.path,
            repo: item.repository?.full_name,
            url: item.html_url,
          })) || [],
          totalCount: data.total_count,
          message: `Found ${data.total_count} code results for "${query}".`,
        };
      }

      case 'notifications': {
        const res = await fetch(`https://api.github.com/notifications?per_page=${limit}`, { headers });
        if (!res.ok) return { error: `GitHub API error: ${res.status}` };
        const notifications = await res.json() as any[];
        return {
          notifications: notifications.map(n => ({
            id: n.id,
            reason: n.reason,
            title: n.subject?.title,
            type: n.subject?.type,
            repo: n.repository?.full_name,
            updatedAt: n.updated_at,
            unread: n.unread,
          })),
          count: notifications.length,
          message: `You have ${notifications.length} notifications.`,
        };
      }

      case 'star': {
        if (!owner || !repo) return { error: 'owner and repo are required for star action' };

        // Check if already starred
        const checkRes = await fetch(`https://api.github.com/user/starred/${owner}/${repo}`, { headers });
        if (checkRes.status === 204) {
          // Already starred — unstar
          const res = await fetch(`https://api.github.com/user/starred/${owner}/${repo}`, { method: 'DELETE', headers });
          if (!res.ok && res.status !== 204) return { error: `Failed to unstar: ${res.status}` };
          return { success: true, action: 'unstarred', message: `✅ Unstarred ${owner}/${repo}` };
        } else {
          // Not starred — star it
          const res = await fetch(`https://api.github.com/user/starred/${owner}/${repo}`, { method: 'PUT', headers });
          if (!res.ok && res.status !== 204) return { error: `Failed to star: ${res.status}` };
          return { success: true, action: 'starred', message: `✅ Starred ${owner}/${repo}` };
        }
      }

      case 'profile': {
        const res = await fetch('https://api.github.com/user', { headers });
        if (!res.ok) return { error: `GitHub API error: ${res.status}` };
        const user = await res.json() as any;
        return {
          username: user.login,
          name: user.name,
          bio: user.bio,
          company: user.company,
          location: user.location,
          email: user.email,
          publicRepos: user.public_repos,
          followers: user.followers,
          following: user.following,
          createdAt: user.created_at,
          url: user.html_url,
        };
      }

      case 'commits': {
        if (!owner || !repo) return { error: 'owner and repo are required for commits action' };
        let url = `https://api.github.com/repos/${owner}/${repo}/commits?per_page=${limit}`;
        if (branch) url += `&sha=${encodeURIComponent(branch as string)}`;

        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `GitHub API error: ${res.status}` };
        const commits = await res.json() as any[];
        return {
          commits: commits.map(c => ({
            sha: c.sha?.slice(0, 7),
            message: c.commit?.message?.split('\n')[0],
            author: c.commit?.author?.name,
            date: c.commit?.author?.date,
            url: c.html_url,
          })),
          count: commits.length,
          message: `Found ${commits.length} recent commits in ${owner}/${repo}.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: repos, issues, pullRequests, createIssue, createPR, searchCode, notifications, star, profile, commits` };
    }
  },
});
