/**
 * Google Drive Tool
 * 
 * Full Google Drive management — list, search, read, create, share files and folders.
 * Requires Google OAuth with Drive scope.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getValidGoogleToken, loadGoogleTokens, missingGoogleFeature } from '../../lib/google';

export default defineTool({
  name: 'google-drive',
  description: `Full Google Drive management — list, search, read, create, update, share, and organize files and folders. Only works if Google is connected with Drive scope.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "list", "search", "get", "read", "create", "createFolder", "update", "delete", "share", "move", "copy", "export"',
      required: true,
    },
    fileId: {
      type: 'string',
      description: 'File/folder ID for operations that need it',
      required: false,
    },
    query: {
      type: 'string',
      description: 'Search query (supports Drive query syntax: name contains, mimeType, modifiedTime, etc.)',
      required: false,
    },
    name: {
      type: 'string',
      description: 'File/folder name for create operations',
      required: false,
    },
    content: {
      type: 'string',
      description: 'Text content for creating/updating text files or Google Docs',
      required: false,
    },
    mimeType: {
      type: 'string',
      description: 'MIME type: "document" (Google Doc), "spreadsheet" (Google Sheet), "presentation" (Google Slides), "folder", or standard MIME types',
      required: false,
    },
    parentId: {
      type: 'string',
      description: 'Parent folder ID (default: root)',
      required: false,
    },
    shareWith: {
      type: 'string',
      description: 'Email address to share with',
      required: false,
    },
    shareRole: {
      type: 'string',
      description: 'Share role: "reader", "commenter", "writer", "owner"',
      required: false,
    },
    exportFormat: {
      type: 'string',
      description: 'Export format for Google Docs: "pdf", "docx", "txt", "html", "md"',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 20)',
      required: false,
    },
  },
  execute: async ({ action, fileId, query, name, content, mimeType, parentId, shareWith, shareRole, exportFormat, maxResults }, ctx) => {
    ctx.log(`📁 Drive: ${action} ${name || fileId || query || ''}`);

    // Permission check
    const permission = await checkPermission('drive', String(action), ctx);
    if (!permission.allowed) return permission;

    // Load tokens
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    }

    // Google must have allowed this feature (it's asked for separately)

    const notAllowed = missingGoogleFeature(tokens, 'drive');

    if (notAllowed) return notAllowed;


    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const limit = (maxResults as number) || 20;

    // MIME type shortcuts
    const mimeTypes: Record<string, string> = {
      document: 'application/vnd.google-apps.document',
      spreadsheet: 'application/vnd.google-apps.spreadsheet',
      presentation: 'application/vnd.google-apps.presentation',
      folder: 'application/vnd.google-apps.folder',
      pdf: 'application/pdf',
      text: 'text/plain',
    };

    const exportMimeTypes: Record<string, string> = {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      txt: 'text/plain',
      html: 'text/html',
      md: 'text/plain',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      csv: 'text/csv',
    };

    switch (action) {
      case 'list': {
        let url = `https://www.googleapis.com/drive/v3/files?pageSize=${limit}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink,parents,shared)`;
        if (parentId) {
          url += `&q='${parentId}' in parents`;
        }
        url += '&orderBy=modifiedTime desc';

        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `Drive API error: ${res.status}` };
        const data = await res.json() as any;

        return {
          files: (data.files || []).map((f: any) => ({
            id: f.id,
            name: f.name,
            type: f.mimeType?.includes('folder') ? 'folder' : 'file',
            mimeType: f.mimeType,
            size: f.size ? `${Math.round(parseInt(f.size) / 1024)}KB` : null,
            modified: f.modifiedTime,
            url: f.webViewLink,
            shared: f.shared,
          })),
          count: data.files?.length || 0,
        };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        // Build search query - support natural language conversion
        let searchQuery = query as string;
        if (!searchQuery.includes(':') && !searchQuery.includes("'")) {
          // Natural language - search by name
          searchQuery = `name contains '${searchQuery}'`;
        }

        const url = `https://www.googleapis.com/drive/v3/files?pageSize=${limit}&q=${encodeURIComponent(searchQuery)}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=modifiedTime desc`;
        const res = await fetch(url, { headers });
        if (!res.ok) return { error: `Drive search failed: ${res.status}` };
        const data = await res.json() as any;

        return {
          results: (data.files || []).map((f: any) => ({
            id: f.id,
            name: f.name,
            type: f.mimeType?.includes('folder') ? 'folder' : 'file',
            mimeType: f.mimeType,
            modified: f.modifiedTime,
            url: f.webViewLink,
          })),
          query,
          count: data.files?.length || 0,
        };
      }

      case 'get': {
        if (!fileId) return { error: 'fileId is required for get action' };

        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name,mimeType,size,modifiedTime,createdTime,webViewLink,owners,shared,sharingUser,permissions`, { headers });
        if (!res.ok) return { error: `Failed to get file: ${res.status}` };
        const file = await res.json() as any;

        return {
          id: file.id,
          name: file.name,
          mimeType: file.mimeType,
          size: file.size ? `${Math.round(parseInt(file.size) / 1024)}KB` : null,
          created: file.createdTime,
          modified: file.modifiedTime,
          url: file.webViewLink,
          owners: file.owners?.map((o: any) => o.emailAddress),
          shared: file.shared,
          permissions: file.permissions?.map((p: any) => ({ email: p.emailAddress, role: p.role })),
        };
      }

      case 'read': {
        if (!fileId) return { error: 'fileId is required for read action' };

        // First get file metadata to check type
        const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=mimeType,name`, { headers });
        if (!metaRes.ok) return { error: `Failed to get file metadata: ${metaRes.status}` };
        const meta = await metaRes.json() as any;

        // For Google Docs/Sheets/Slides, export as text
        if (meta.mimeType?.startsWith('application/vnd.google-apps')) {
          const exportMime = meta.mimeType.includes('spreadsheet') ? 'text/csv' : 'text/plain';
          const exportRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=${encodeURIComponent(exportMime)}`, { headers });
          if (!exportRes.ok) return { error: `Failed to export file: ${exportRes.status}` };
          const content = await exportRes.text();
          return {
            id: fileId,
            name: meta.name,
            mimeType: meta.mimeType,
            content: content.slice(0, 10000), // Limit content size
            truncated: content.length > 10000,
          };
        }

        // For regular files, download content
        const downloadRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, { headers });
        if (!downloadRes.ok) return { error: `Failed to download file: ${downloadRes.status}` };
        
        // Check if it's a text file
        if (meta.mimeType?.startsWith('text/') || meta.mimeType === 'application/json') {
          const content = await downloadRes.text();
          return {
            id: fileId,
            name: meta.name,
            mimeType: meta.mimeType,
            content: content.slice(0, 10000),
            truncated: content.length > 10000,
          };
        }

        return {
          id: fileId,
          name: meta.name,
          mimeType: meta.mimeType,
          note: 'Binary file - content not readable as text. Use export action for Google Docs.',
        };
      }

      case 'create': {
        if (!name) return { error: 'name is required for create action' };

        const fileMimeType = mimeTypes[(mimeType as string)?.toLowerCase()] || (mimeType as string) || 'application/vnd.google-apps.document';
        
        const metadata: any = {
          name,
          mimeType: fileMimeType,
        };
        if (parentId) metadata.parents = [parentId];

        // For Google Docs with content, we need to use multipart upload
        if (content && fileMimeType === 'application/vnd.google-apps.document') {
          // Create empty doc first
          const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
            method: 'POST',
            headers,
            body: JSON.stringify(metadata),
          });
          if (!createRes.ok) return { error: `Failed to create file: ${createRes.status}` };
          const created = await createRes.json() as any;

          // Then update with content using Docs API
          const docsRes = await fetch(`https://docs.googleapis.com/v1/documents/${created.id}:batchUpdate`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              requests: [{
                insertText: {
                  location: { index: 1 },
                  text: content,
                },
              }],
            }),
          });

          if (!docsRes.ok) {
            ctx.log(`Warning: Created doc but failed to add content: ${docsRes.status}`);
          }

          ctx.log(`✅ Created Google Doc: ${name}`);
          return {
            created: true,
            id: created.id,
            name: created.name,
            url: created.webViewLink,
            message: `📄 Created "${name}"`,
          };
        }

        // Simple metadata-only creation (for folders or empty docs)
        const res = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
          method: 'POST',
          headers,
          body: JSON.stringify(metadata),
        });
        if (!res.ok) return { error: `Failed to create file: ${res.status} ${await res.text()}` };
        const file = await res.json() as any;

        ctx.log(`✅ Created: ${name}`);
        return {
          created: true,
          id: file.id,
          name: file.name,
          url: file.webViewLink,
          message: `📄 Created "${name}"`,
        };
      }

      case 'createFolder': {
        if (!name) return { error: 'name is required for createFolder action' };

        const metadata: any = {
          name,
          mimeType: 'application/vnd.google-apps.folder',
        };
        if (parentId) metadata.parents = [parentId];

        const res = await fetch('https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink', {
          method: 'POST',
          headers,
          body: JSON.stringify(metadata),
        });
        if (!res.ok) return { error: `Failed to create folder: ${res.status}` };
        const folder = await res.json() as any;

        ctx.log(`✅ Created folder: ${name}`);
        return {
          created: true,
          id: folder.id,
          name: folder.name,
          url: folder.webViewLink,
          message: `📁 Created folder "${name}"`,
        };
      }

      case 'update': {
        if (!fileId) return { error: 'fileId is required for update action' };

        // Get current file info
        const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=mimeType,name`, { headers });
        if (!metaRes.ok) return { error: `File not found: ${metaRes.status}` };
        const meta = await metaRes.json() as any;

        // Update content for Google Docs
        if (content && meta.mimeType === 'application/vnd.google-apps.document') {
          // Clear and rewrite document
          const docsRes = await fetch(`https://docs.googleapis.com/v1/documents/${fileId}`, { headers });
          if (!docsRes.ok) return { error: `Failed to read doc: ${docsRes.status}` };
          const doc = await docsRes.json() as any;

          const requests: any[] = [];
          
          // Delete existing content if any
          const endIndex = doc.body?.content?.[doc.body.content.length - 1]?.endIndex || 1;
          if (endIndex > 2) {
            requests.push({
              deleteContentRange: {
                range: { startIndex: 1, endIndex: endIndex - 1 },
              },
            });
          }

          // Insert new content
          requests.push({
            insertText: {
              location: { index: 1 },
              text: content,
            },
          });

          const updateRes = await fetch(`https://docs.googleapis.com/v1/documents/${fileId}:batchUpdate`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ requests }),
          });
          if (!updateRes.ok) return { error: `Failed to update doc: ${updateRes.status}` };

          ctx.log(`✅ Updated document: ${meta.name}`);
          return { updated: true, id: fileId, name: meta.name, message: `✅ Updated "${meta.name}"` };
        }

        // Update metadata (name)
        if (name) {
          const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=id,name`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ name }),
          });
          if (!res.ok) return { error: `Failed to rename: ${res.status}` };
          const updated = await res.json() as any;
          return { updated: true, id: updated.id, name: updated.name, message: `✅ Renamed to "${name}"` };
        }

        return { error: 'Provide name (to rename) or content (to update document text)' };
      }

      case 'delete': {
        if (!fileId) return { error: 'fileId is required for delete action' };

        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) return { error: `Failed to delete: ${res.status}` };

        ctx.log(`🗑️ Deleted file: ${fileId}`);
        return { deleted: true, fileId, message: '✅ File deleted.' };
      }

      case 'share': {
        if (!fileId) return { error: 'fileId is required for share action' };
        if (!shareWith) return { error: 'shareWith (email address) is required for share action' };

        const role = (shareRole as string) || 'reader';
        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/permissions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            type: 'user',
            role,
            emailAddress: shareWith,
          }),
        });
        if (!res.ok) return { error: `Failed to share: ${res.status} ${await res.text()}` };

        ctx.log(`✅ Shared with ${shareWith} as ${role}`);
        return { shared: true, fileId, sharedWith: shareWith, role, message: `✅ Shared with ${shareWith} (${role})` };
      }

      case 'move': {
        if (!fileId) return { error: 'fileId is required for move action' };
        if (!parentId) return { error: 'parentId (destination folder) is required for move action' };

        // Get current parents
        const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?fields=parents,name`, { headers });
        if (!metaRes.ok) return { error: `File not found: ${metaRes.status}` };
        const meta = await metaRes.json() as any;

        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?addParents=${parentId}&removeParents=${meta.parents?.join(',') || ''}&fields=id,name,parents`, {
          method: 'PATCH',
          headers,
        });
        if (!res.ok) return { error: `Failed to move: ${res.status}` };

        ctx.log(`✅ Moved ${meta.name}`);
        return { moved: true, fileId, newParent: parentId, message: `✅ Moved "${meta.name}"` };
      }

      case 'copy': {
        if (!fileId) return { error: 'fileId is required for copy action' };

        const metadata: any = {};
        if (name) metadata.name = name;
        if (parentId) metadata.parents = [parentId];

        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/copy?fields=id,name,webViewLink`, {
          method: 'POST',
          headers,
          body: JSON.stringify(metadata),
        });
        if (!res.ok) return { error: `Failed to copy: ${res.status}` };
        const copy = await res.json() as any;

        ctx.log(`✅ Copied to ${copy.name}`);
        return { copied: true, id: copy.id, name: copy.name, url: copy.webViewLink, message: `✅ Copied as "${copy.name}"` };
      }

      case 'export': {
        if (!fileId) return { error: 'fileId is required for export action' };
        if (!exportFormat) return { error: 'exportFormat is required (pdf, docx, txt, html, md, xlsx, csv)' };

        const exportMime = exportMimeTypes[(exportFormat as string).toLowerCase()];
        if (!exportMime) return { error: `Unsupported export format: ${exportFormat}. Use: pdf, docx, txt, html, md, xlsx, csv` };

        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}/export?mimeType=${encodeURIComponent(exportMime)}`, { headers });
        if (!res.ok) return { error: `Failed to export: ${res.status}` };

        // For text formats, return content directly
        if (exportMime.startsWith('text/')) {
          const content = await res.text();
          return {
            exported: true,
            format: exportFormat,
            content: content.slice(0, 10000),
            truncated: content.length > 10000,
          };
        }

        // For binary formats, return info
        return {
          exported: true,
          format: exportFormat,
          mimeType: exportMime,
          note: `Binary export ready. Use the Drive UI to download as ${exportFormat}.`,
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: list, search, get, read, create, createFolder, update, delete, share, move, copy, export` };
    }
  },
});
