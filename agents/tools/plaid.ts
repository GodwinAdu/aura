/**
 * Plaid Tool
 * 
 * Banking and financial data via Plaid — account balances, transactions, spending insights.
 * Requires PLAID_CLIENT_ID, PLAID_SECRET, and user to have linked bank accounts.
 */

import { defineTool } from '@kernova/framework';
import { checkPermission } from '../../lib/permissions';
import { storageGet, storageSet } from '../../lib/storage';

interface PlaidTokens {
  access_token: string;
  item_id: string;
  institution_name?: string;
  linked_at?: string;
}

export default defineTool({
  name: 'plaid',
  description: `Banking data via Plaid — view account balances, recent transactions, and spending insights. Requires Plaid to be configured and bank accounts linked.`,
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "accounts", "balances", "transactions", "spending", "categories", "recurring"',
      required: true,
    },
    startDate: {
      type: 'string',
      description: 'Start date for transactions (YYYY-MM-DD, default: 30 days ago)',
      required: false,
    },
    endDate: {
      type: 'string',
      description: 'End date for transactions (YYYY-MM-DD, default: today)',
      required: false,
    },
    accountId: {
      type: 'string',
      description: 'Specific account ID to filter by',
      required: false,
    },
    category: {
      type: 'string',
      description: 'Transaction category to filter by (e.g., "Food and Drink", "Transportation")',
      required: false,
    },
    maxResults: {
      type: 'number',
      description: 'Max transactions to return (default: 50)',
      required: false,
    },
  },
  execute: async ({ action, startDate, endDate, accountId, category, maxResults }, ctx) => {
    ctx.log(`🏦 Plaid: ${action}`);

    // Permission check
    const permission = await checkPermission('plaid', String(action), ctx);
    if (!permission.allowed) return permission;

    // Check Plaid credentials
    const clientId = process.env.PLAID_CLIENT_ID;
    const secret = process.env.PLAID_SECRET;
    const env = process.env.PLAID_ENV || 'sandbox';

    if (!clientId || !secret) {
      return {
        error: 'Plaid not configured. Add PLAID_CLIENT_ID and PLAID_SECRET to .env.local',
        action_needed: 'configure_plaid',
      };
    }

    // Load access tokens
    const tokens = await storageGet<PlaidTokens[]>('plaid-tokens');
    if (!tokens || tokens.length === 0) {
      return {
        error: 'No bank accounts linked. User needs to link their bank account first.',
        action_needed: 'link_bank_account',
      };
    }

    const baseUrl = env === 'production'
      ? 'https://production.plaid.com'
      : env === 'development'
        ? 'https://development.plaid.com'
        : 'https://sandbox.plaid.com';

    // Helper for Plaid API calls
    const plaidApi = async (endpoint: string, body: any) => {
      const res = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: clientId,
          secret,
          ...body,
        }),
      });
      if (!res.ok) {
        const error = await res.json() as any;
        return { error: `Plaid error: ${error.error_message || res.status}` };
      }
      return await res.json();
    };

    // Default date range (last 30 days)
    const end = endDate || new Date().toISOString().split('T')[0];
    const start = startDate || (() => {
      const d = new Date();
      d.setDate(d.getDate() - 30);
      return d.toISOString().split('T')[0];
    })();

    const limit = (maxResults as number) || 50;

    switch (action) {
      case 'accounts': {
        const allAccounts: any[] = [];

        for (const token of tokens) {
          const result = await plaidApi('/accounts/get', { access_token: token.access_token });
          if ('error' in result) continue;

          allAccounts.push(...(result.accounts || []).map((acc: any) => ({
            id: acc.account_id,
            name: acc.name,
            officialName: acc.official_name,
            type: acc.type,
            subtype: acc.subtype,
            institution: token.institution_name,
            mask: acc.mask,
            balance: {
              available: acc.balances.available,
              current: acc.balances.current,
              limit: acc.balances.limit,
              currency: acc.balances.iso_currency_code || 'USD',
            },
          })));
        }

        return {
          accounts: allAccounts,
          count: allAccounts.length,
          institutions: [...new Set(tokens.map(t => t.institution_name).filter(Boolean))],
        };
      }

      case 'balances': {
        let totalAvailable = 0;
        let totalCurrent = 0;
        const accountBalances: any[] = [];

        for (const token of tokens) {
          const result = await plaidApi('/accounts/balance/get', { access_token: token.access_token });
          if ('error' in result) continue;

          for (const acc of result.accounts || []) {
            const available = acc.balances.available || 0;
            const current = acc.balances.current || 0;

            // Only sum checking/savings for total (not credit cards)
            if (acc.type === 'depository') {
              totalAvailable += available;
              totalCurrent += current;
            }

            accountBalances.push({
              name: acc.name,
              type: acc.type,
              subtype: acc.subtype,
              available,
              current,
              currency: acc.balances.iso_currency_code || 'USD',
              institution: token.institution_name,
            });
          }
        }

        return {
          balances: accountBalances,
          totals: {
            availableCash: totalAvailable,
            currentBalance: totalCurrent,
            currency: 'USD',
          },
          asOf: new Date().toISOString(),
        };
      }

      case 'transactions': {
        const allTransactions: any[] = [];

        for (const token of tokens) {
          const result = await plaidApi('/transactions/get', {
            access_token: token.access_token,
            start_date: start,
            end_date: end,
            options: accountId ? {
              count: limit,
              offset: 0,
              account_ids: [accountId as string],
            } : {
              count: limit,
              offset: 0,
            },
          });
          if ('error' in result) continue;

          for (const tx of (result as any).transactions || []) {
            // Filter by category if specified
            if (category && !tx.category?.some((c: string) => c.toLowerCase().includes((category as string).toLowerCase()))) {
              continue;
            }

            allTransactions.push({
              id: tx.transaction_id,
              name: tx.name,
              merchantName: tx.merchant_name,
              amount: tx.amount,
              currency: tx.iso_currency_code || 'USD',
              date: tx.date,
              category: tx.category,
              pending: tx.pending,
              accountId: tx.account_id,
            });
          }
        }

        // Sort by date descending
        allTransactions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

        return {
          transactions: allTransactions.slice(0, limit),
          count: allTransactions.length,
          dateRange: { start, end },
          filter: category ? { category } : null,
        };
      }

      case 'spending': {
        const allTransactions: any[] = [];

        for (const token of tokens) {
          const result = await plaidApi('/transactions/get', {
            access_token: token.access_token,
            start_date: start,
            end_date: end,
            options: { count: 500, offset: 0 },
          });
          if ('error' in result) continue;
          allTransactions.push(...(result.transactions || []));
        }

        // Calculate spending by category (positive amounts are outflows in Plaid)
        const byCategory: Record<string, number> = {};
        let totalSpending = 0;

        for (const tx of allTransactions) {
          if (tx.amount > 0 && !tx.pending) { // Positive = money out
            const cat = tx.category?.[0] || 'Uncategorized';
            byCategory[cat] = (byCategory[cat] || 0) + tx.amount;
            totalSpending += tx.amount;
          }
        }

        // Sort categories by amount
        const sortedCategories = Object.entries(byCategory)
          .map(([category, amount]) => ({
            category,
            amount: Math.round(amount * 100) / 100,
            percentage: Math.round((amount / totalSpending) * 1000) / 10,
          }))
          .sort((a, b) => b.amount - a.amount);

        return {
          spending: {
            total: Math.round(totalSpending * 100) / 100,
            currency: 'USD',
            byCategory: sortedCategories,
          },
          dateRange: { start, end },
          transactionCount: allTransactions.filter(tx => tx.amount > 0).length,
        };
      }

      case 'categories': {
        // Return Plaid's transaction categories
        const result = await plaidApi('/categories/get', {});
        if ('error' in result) return result;

        // Group by primary category
        const grouped: Record<string, string[]> = {};
        for (const cat of result.categories || []) {
          const primary = cat.hierarchy?.[0];
          if (primary) {
            if (!grouped[primary]) grouped[primary] = [];
            if (cat.hierarchy.length > 1) {
              grouped[primary].push(cat.hierarchy.slice(1).join(' > '));
            }
          }
        }

        return {
          categories: Object.entries(grouped).map(([primary, subcategories]) => ({
            primary,
            subcategories: [...new Set(subcategories)].slice(0, 10),
          })),
          count: Object.keys(grouped).length,
        };
      }

      case 'recurring': {
        const allTransactions: any[] = [];

        for (const token of tokens) {
          // Get 90 days of transactions to detect recurring
          const ninetyDaysAgo = new Date();
          ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

          const result = await plaidApi('/transactions/get', {
            access_token: token.access_token,
            start_date: ninetyDaysAgo.toISOString().split('T')[0],
            end_date: end,
            options: { count: 500, offset: 0 },
          });
          if ('error' in result) continue;
          allTransactions.push(...(result.transactions || []));
        }

        // Detect recurring by merchant name
        const merchantCounts: Record<string, { count: number; amounts: number[]; dates: string[] }> = {};
        
        for (const tx of allTransactions) {
          const merchant = tx.merchant_name || tx.name;
          if (!merchantCounts[merchant]) {
            merchantCounts[merchant] = { count: 0, amounts: [], dates: [] };
          }
          merchantCounts[merchant].count++;
          merchantCounts[merchant].amounts.push(tx.amount);
          merchantCounts[merchant].dates.push(tx.date);
        }

        // Filter to recurring (3+ occurrences with similar amounts)
        const recurring = Object.entries(merchantCounts)
          .filter(([, data]) => {
            if (data.count < 3) return false;
            // Check if amounts are similar (within 10%)
            const avgAmount = data.amounts.reduce((a, b) => a + b, 0) / data.amounts.length;
            return data.amounts.every(a => Math.abs(a - avgAmount) / avgAmount < 0.1);
          })
          .map(([merchant, data]) => ({
            merchant,
            occurrences: data.count,
            averageAmount: Math.round(data.amounts.reduce((a, b) => a + b, 0) / data.amounts.length * 100) / 100,
            lastCharge: data.dates.sort().reverse()[0],
            estimatedMonthly: Math.round(data.amounts.reduce((a, b) => a + b, 0) / 3 * 100) / 100,
          }))
          .sort((a, b) => b.averageAmount - a.averageAmount);

        const totalMonthly = recurring.reduce((sum, r) => sum + r.estimatedMonthly, 0);

        return {
          recurring,
          count: recurring.length,
          estimatedMonthlyTotal: Math.round(totalMonthly * 100) / 100,
          currency: 'USD',
          note: 'Based on last 90 days of transactions',
        };
      }

      default:
        return { error: `Unknown action: "${action}". Available: accounts, balances, transactions, spending, categories, recurring` };
    }
  },
});
