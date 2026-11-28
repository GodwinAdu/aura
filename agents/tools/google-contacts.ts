/**
 * Google Contacts Tool
 * 
 * Read and manage Google Contacts — search, get details, create, update contacts.
 * Uses the Google People API.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { getValidGoogleToken, loadGoogleTokens, missingGoogleFeature } from '../../lib/google';

export default defineTool({
  name: 'google-contacts',
  description: `Google Contacts management — search, view, create, update, and delete contacts. Uses the People API to sync with Gmail and Google ecosystem.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "list", "search", "get", "create", "update", "delete", "groups", "birthdays"',
      required: true,
    },
    query: {
      type: 'string',
      description: 'Search query (name, email, phone number)',
      required: false,
    },
    resourceName: {
      type: 'string',
      description: 'Contact resource name (e.g., "people/c123456") for get/update/delete',
      required: false,
    },
    name: {
      type: 'string',
      description: 'Full name for create/update',
      required: false,
    },
    email: {
      type: 'string',
      description: 'Email address for create/update',
      required: false,
    },
    phone: {
      type: 'string',
      description: 'Phone number for create/update',
      required: false,
    },
    company: {
      type: 'string',
      description: 'Company/organization name',
      required: false,
    },
    jobTitle: {
      type: 'string',
      description: 'Job title',
      required: false,
    },
    notes: {
      type: 'string',
      description: 'Notes about the contact',
      required: false,
    },
    birthday: {
      type: 'string',
      description: 'Birthday (YYYY-MM-DD or MM-DD)',
      required: false,
    },
    address: {
      type: 'string',
      description: 'Physical address',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max results to return (default: 20)',
      required: false,
    },
  },
  execute: async ({ action, query, resourceName, name, email, phone, company, jobTitle, notes, birthday, address, maxResults }, ctx) => {
    ctx.log(`📇 Contacts: ${action} ${query || name || resourceName || ''}`);

    // Permission check
    const permission = await checkPermission('contacts', String(action), ctx);
    if (!permission.allowed) return permission;

    // Load tokens
    const tokens = await loadGoogleTokens();
    if (!tokens) {
      return { error: 'Google not connected. Ask user to connect in Settings → Integrations.', action_needed: 'connect_google' };
    }

    // Google must have allowed this feature (it's asked for separately)

    const notAllowed = missingGoogleFeature(tokens, 'contacts');

    if (notAllowed) return notAllowed;


    const accessToken = await getValidGoogleToken(tokens);
    if (!accessToken) {
      return { error: 'Google token expired. User needs to reconnect.' };
    }

    const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };
    const limit = (maxResults as number) || 20;
    const personFields = 'names,emailAddresses,phoneNumbers,organizations,biographies,birthdays,addresses,photos,memberships';

    // Helper to parse contact data
    const parseContact = (person: any) => ({
      resourceName: person.resourceName,
      name: person.names?.[0]?.displayName,
      firstName: person.names?.[0]?.givenName,
      lastName: person.names?.[0]?.familyName,
      emails: person.emailAddresses?.map((e: any) => ({ email: e.value, type: e.type })) || [],
      phones: person.phoneNumbers?.map((p: any) => ({ number: p.value, type: p.type })) || [],
      company: person.organizations?.[0]?.name,
      jobTitle: person.organizations?.[0]?.title,
      birthday: person.birthdays?.[0]?.date ? 
        `${person.birthdays[0].date.month}/${person.birthdays[0].date.day}${person.birthdays[0].date.year ? '/' + person.birthdays[0].date.year : ''}` : null,
      address: person.addresses?.[0]?.formattedValue,
      photo: person.photos?.[0]?.url,
      notes: person.biographies?.[0]?.value,
    });

    switch (action) {
      case 'list': {
        const res = await fetch(`https://people.googleapis.com/v1/people/me/connections?pageSize=${limit}&personFields=${personFields}&sortOrder=LAST_MODIFIED_DESCENDING`, { headers });
        if (!res.ok) return { error: `Contacts API error: ${res.status}` };
        const data = await res.json() as any;

        return {
          contacts: (data.connections || []).map(parseContact),
          count: data.connections?.length || 0,
          totalPeople: data.totalPeople,
        };
      }

      case 'search': {
        if (!query) return { error: 'query is required for search action' };

        const res = await fetch(`https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(query as string)}&pageSize=${limit}&readMask=${personFields}`, { headers });
        if (!res.ok) return { error: `Contacts search failed: ${res.status}` };
        const data = await res.json() as any;

        return {
          results: (data.results || []).map((r: any) => parseContact(r.person)),
          query,
          count: data.results?.length || 0,
        };
      }

      case 'get': {
        if (!resourceName) return { error: 'resourceName is required for get action (e.g., "people/c123456")' };

        const res = await fetch(`https://people.googleapis.com/v1/${resourceName}?personFields=${personFields}`, { headers });
        if (!res.ok) return { error: `Failed to get contact: ${res.status}` };
        const person = await res.json() as any;

        return parseContact(person);
      }

      case 'create': {
        if (!name && !email) return { error: 'At least name or email is required to create a contact' };

        const personData: any = {};

        if (name) {
          const nameParts = (name as string).split(' ');
          personData.names = [{
            givenName: nameParts[0],
            familyName: nameParts.slice(1).join(' ') || undefined,
          }];
        }

        if (email) {
          personData.emailAddresses = [{ value: email }];
        }

        if (phone) {
          personData.phoneNumbers = [{ value: phone }];
        }

        if (company || jobTitle) {
          personData.organizations = [{
            name: company || undefined,
            title: jobTitle || undefined,
          }];
        }

        if (notes) {
          personData.biographies = [{ value: notes, contentType: 'TEXT_PLAIN' }];
        }

        if (birthday) {
          const parts = (birthday as string).split('-');
          if (parts.length >= 2) {
            personData.birthdays = [{
              date: {
                year: parts.length === 3 ? parseInt(parts[0]) : undefined,
                month: parseInt(parts.length === 3 ? parts[1] : parts[0]),
                day: parseInt(parts.length === 3 ? parts[2] : parts[1]),
              },
            }];
          }
        }

        if (address) {
          personData.addresses = [{ formattedValue: address }];
        }

        const res = await fetch(`https://people.googleapis.com/v1/people:createContact?personFields=${personFields}`, {
          method: 'POST',
          headers,
          body: JSON.stringify(personData),
        });
        if (!res.ok) return { error: `Failed to create contact: ${res.status} ${await res.text()}` };
        const created = await res.json() as any;

        ctx.log(`✅ Created contact: ${name || email}`);
        return {
          created: true,
          ...parseContact(created),
          message: `✅ Contact created: ${name || email}`,
        };
      }

      case 'update': {
        if (!resourceName) return { error: 'resourceName is required for update action' };

        // Get existing contact first
        const getRes = await fetch(`https://people.googleapis.com/v1/${resourceName}?personFields=${personFields}`, { headers });
        if (!getRes.ok) return { error: `Contact not found: ${getRes.status}` };
        const existing = await getRes.json() as any;

        // Build update mask and data
        const updatePersonFields: string[] = [];
        const personData: any = {};

        if (name) {
          const nameParts = (name as string).split(' ');
          personData.names = [{
            givenName: nameParts[0],
            familyName: nameParts.slice(1).join(' ') || undefined,
          }];
          updatePersonFields.push('names');
        }

        if (email) {
          personData.emailAddresses = [{ value: email }];
          updatePersonFields.push('emailAddresses');
        }

        if (phone) {
          personData.phoneNumbers = [{ value: phone }];
          updatePersonFields.push('phoneNumbers');
        }

        if (company || jobTitle) {
          personData.organizations = [{
            name: company || existing.organizations?.[0]?.name,
            title: jobTitle || existing.organizations?.[0]?.title,
          }];
          updatePersonFields.push('organizations');
        }

        if (notes) {
          personData.biographies = [{ value: notes, contentType: 'TEXT_PLAIN' }];
          updatePersonFields.push('biographies');
        }

        if (birthday) {
          const parts = (birthday as string).split('-');
          if (parts.length >= 2) {
            personData.birthdays = [{
              date: {
                year: parts.length === 3 ? parseInt(parts[0]) : undefined,
                month: parseInt(parts.length === 3 ? parts[1] : parts[0]),
                day: parseInt(parts.length === 3 ? parts[2] : parts[1]),
              },
            }];
            updatePersonFields.push('birthdays');
          }
        }

        if (address) {
          personData.addresses = [{ formattedValue: address }];
          updatePersonFields.push('addresses');
        }

        if (updatePersonFields.length === 0) {
          return { error: 'Provide at least one field to update (name, email, phone, company, jobTitle, notes, birthday, address)' };
        }

        personData.etag = existing.etag;

        const res = await fetch(`https://people.googleapis.com/v1/${resourceName}:updateContact?updatePersonFields=${updatePersonFields.join(',')}`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(personData),
        });
        if (!res.ok) return { error: `Failed to update contact: ${res.status}` };
        const updated = await res.json() as any;

        ctx.log(`✅ Updated contact: ${updated.names?.[0]?.displayName || resourceName}`);
        return {
          updated: true,
          ...parseContact(updated),
          message: `✅ Contact updated`,
        };
      }

      case 'delete': {
        if (!resourceName) return { error: 'resourceName is required for delete action' };

        const res = await fetch(`https://people.googleapis.com/v1/${resourceName}:deleteContact`, {
          method: 'DELETE',
          headers,
        });
        if (!res.ok) return { error: `Failed to delete contact: ${res.status}` };

        ctx.log(`🗑️ Deleted contact: ${resourceName}`);
        return { deleted: true, resourceName, message: '✅ Contact deleted.' };
      }

      case 'groups': {
        const res = await fetch(`https://people.googleapis.com/v1/contactGroups?pageSize=${limit}`, { headers });
        if (!res.ok) return { error: `Failed to get contact groups: ${res.status}` };
        const data = await res.json() as any;

        return {
          groups: (data.contactGroups || []).map((g: any) => ({
            resourceName: g.resourceName,
            name: g.name,
            formattedName: g.formattedName,
            memberCount: g.memberCount,
            groupType: g.groupType,
          })),
          count: data.contactGroups?.length || 0,
        };
      }

      case 'birthdays': {
        // Get contacts with birthdays coming up
        const res = await fetch(`https://people.googleapis.com/v1/people/me/connections?pageSize=100&personFields=names,birthdays,emailAddresses,phoneNumbers`, { headers });
        if (!res.ok) return { error: `Contacts API error: ${res.status}` };
        const data = await res.json() as any;

        const today = new Date();
        const thisMonth = today.getMonth() + 1;
        const thisDay = today.getDate();

        const upcoming = (data.connections || [])
          .filter((p: any) => p.birthdays?.[0]?.date)
          .map((p: any) => {
            const bd = p.birthdays[0].date;
            const daysUntil = (() => {
              const bday = new Date(today.getFullYear(), bd.month - 1, bd.day);
              if (bday < today) bday.setFullYear(today.getFullYear() + 1);
              return Math.ceil((bday.getTime() - today.getTime()) / 86400000);
            })();
            return {
              name: p.names?.[0]?.displayName,
              birthday: `${bd.month}/${bd.day}${bd.year ? '/' + bd.year : ''}`,
              age: bd.year ? today.getFullYear() - bd.year + (bd.month > thisMonth || (bd.month === thisMonth && bd.day > thisDay) ? 0 : 1) : null,
              daysUntil,
              email: p.emailAddresses?.[0]?.value,
              phone: p.phoneNumbers?.[0]?.value,
            };
          })
          .filter((c: any) => c.daysUntil <= 30)
          .sort((a: any, b: any) => a.daysUntil - b.daysUntil);

        return {
          upcomingBirthdays: upcoming,
          count: upcoming.length,
          message: upcoming.length > 0 
            ? `${upcoming.length} birthday${upcoming.length === 1 ? '' : 's'} in the next 30 days`
            : 'No birthdays in the next 30 days',
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: list, search, get, create, update, delete, groups, birthdays` };
    }
  },
});
