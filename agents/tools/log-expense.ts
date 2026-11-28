import { defineTool } from '@kernova/framework';
import { getSettings } from '../../lib/settings';
import { collection } from '../../lib/collections';
import { localDate, namedDate } from '../../lib/time';

interface Entry {
  id: string;
  type: 'expense' | 'income';
  /** Always positive */
  amount: number;
  currency: string;
  category: string;
  description: string;
  recurring: boolean;
  /** Local date, YYYY-MM-DD */
  date: string;
  loggedAt: string;
}

const ledger = collection<Entry>('expenses', 'exp', 50_000);

export const formatMoney = (amount: number, currency: string) =>
  `${currency ? `${currency} ` : ''}${(Math.round(amount * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** The first local date of a period ending today */
function periodStart(period: string, zone: string): { from: string; label: string } {
  const today = localDate(zone);
  switch (period) {
    case 'week': return { from: localDate(zone, new Date(), -6), label: 'the last 7 days' };
    case 'year': return { from: `${today.slice(0, 4)}-01-01`, label: `${today.slice(0, 4)}` };
    case 'all': return { from: '0000-01-01', label: 'all time' };
    default: return { from: `${today.slice(0, 7)}-01`, label: 'this month' };
  }
}

export default defineTool({
  name: 'log-expense',
  description: 'The user\'s spending and income: log a transaction, summarize by category for a period, list recent ones, or delete one. Use when they mention spending money, paying a bill, or getting paid, or ask where their money went.',
  parameters: {
    action: { type: 'string', description: 'log (default), summary, list, or delete', required: false, enum: ['log', 'summary', 'list', 'delete'] },
    amount: { type: 'number', description: 'For log: the amount (positive for spending, negative for income)', required: false },
    category: { type: 'string', description: 'For log: food, transport, entertainment, shopping, bills, health, education, housing, income, savings, other', required: false },
    description: { type: 'string', description: 'For log: what it was for (e.g., "Groceries at Shoprite", "Netflix", "Salary")', required: false },
    recurring: { type: 'boolean', description: 'For log: a recurring payment (subscription, rent, salary)', required: false },
    currency: { type: 'string', description: 'Currency code (e.g., "GHS", "USD"); defaults to the user\'s currency in Settings', required: false },
    date: { type: 'string', description: 'For log: the day, if not today ("yesterday", "2026-11-04")', required: false },
    period: { type: 'string', description: 'For summary and list: week, month (default), year, or all', required: false, enum: ['week', 'month', 'year', 'all'] },
    id: { type: 'string', description: 'For delete: the entry id (from list)', required: false },
  },
  execute: async ({ action, amount, category, description, recurring, currency, date, period, id }, ctx) => {
    const settings = await getSettings();
    const zone = String(settings.timezone || 'UTC');

    if (action === 'delete') {
      if (!id) return { deleted: false, error: 'Which entry? Use action "list" to get its id.' };
      return (await ledger.remove(String(id))) ? { deleted: true } : { deleted: false, error: 'No entry with that id.' };
    }

    if (action === 'summary' || action === 'list') {
      const { from, label } = periodStart(String(period ?? 'month'), zone);
      const entries = (await ledger.all()).filter(e => e.date >= from);
      if (action === 'list') {
        return {
          period: label,
          entries: entries.slice(-30).reverse().map(e => ({
            id: e.id, date: e.date, type: e.type, amount: formatMoney(e.amount, e.currency), category: e.category, description: e.description,
          })),
          ...(entries.length === 0 && { message: `Nothing logged for ${label}.` }),
        };
      }
      // Totals per currency, so different currencies are never added together
      const currencies = [...new Set(entries.map(e => e.currency))];
      const totals = currencies.map(cur => {
        const own = entries.filter(e => e.currency === cur);
        const spent = own.filter(e => e.type === 'expense');
        const byCategory: Record<string, number> = {};
        for (const e of spent) byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amount;
        const spentTotal = spent.reduce((sum, e) => sum + e.amount, 0);
        const income = own.filter(e => e.type === 'income').reduce((sum, e) => sum + e.amount, 0);
        return {
          currency: cur || null,
          spent: formatMoney(spentTotal, cur),
          income: formatMoney(income, cur),
          net: formatMoney(income - spentTotal, cur),
          byCategory: Object.entries(byCategory).sort(([, a], [, b]) => b - a).map(([name, total]) => ({ category: name, total: formatMoney(total, cur) })),
          biggest: [...spent].sort((a, b) => b.amount - a.amount).slice(0, 3).map(e => `${formatMoney(e.amount, cur)} ${e.description} (${e.date})`),
        };
      });
      return { period: label, from, transactions: entries.length, totals, ...(entries.length === 0 && { message: `Nothing logged for ${label}.` }) };
    }

    // log
    const value = Number(amount);
    if (!Number.isFinite(value) || value === 0) return { logged: false, error: 'How much? Ask the user for the amount.' };
    const day = namedDate(date as string | undefined, zone);
    if (!day) return { logged: false, error: `I couldn't work out the day "${date}".` };
    const type = value < 0 || String(category).toLowerCase() === 'income' ? 'income' : 'expense';
    const entry = await ledger.add({
      type,
      amount: Math.abs(value),
      currency: String(currency || settings.currency || '').toUpperCase(),
      category: String(category || (type === 'income' ? 'income' : 'other')).toLowerCase(),
      description: String(description || ''),
      recurring: recurring === true,
      date: day,
      loggedAt: new Date().toISOString(),
    });
    ctx.log(`💳 ${type}: ${formatMoney(entry.amount, entry.currency)} ${entry.description}`);
    return {
      logged: true,
      id: entry.id,
      type,
      amount: formatMoney(entry.amount, entry.currency),
      category: entry.category,
      date: day,
      message: type === 'expense'
        ? `💳 Logged ${formatMoney(entry.amount, entry.currency)} on ${entry.category}${entry.description ? ` (${entry.description})` : ''}.`
        : `💵 Logged income of ${formatMoney(entry.amount, entry.currency)}${entry.description ? ` (${entry.description})` : ''}.`,
      ...(!entry.currency && { note: 'No currency set: ask the user which currency they use and save it with manage-settings (key "currency").' }),
    };
  },
});
