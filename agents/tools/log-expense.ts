import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'log-expense',
  description: 'Log a financial transaction — spending, income, or bill payment. Use when the user mentions spending money, paying bills, receiving income, etc.',
  parameters: {
    amount: {
      type: 'number',
      description: 'Amount in user\'s currency (positive for expenses, negative for income)',
      required: true,
    },
    category: {
      type: 'string',
      description: 'Category: food, transport, entertainment, shopping, bills, health, education, housing, income, savings, other',
      required: true,
    },
    description: {
      type: 'string',
      description: 'What was the expense for (e.g., "Grocery shopping at Walmart", "Netflix subscription", "Salary")',
      required: true,
    },
    recurring: {
      type: 'boolean',
      description: 'Is this a recurring expense (subscription, rent, salary)?',
      required: false,
    },
  },
  execute: async ({ amount, category, description, recurring }, ctx) => {
    const today = new Date().toISOString().split('T')[0];
    const type = (amount as number) < 0 ? 'income' : 'expense';

    ctx.log(`💳 ${type}: $${Math.abs(amount as number)} — ${description} [${category}]`);

    return {
      logged: true,
      type,
      amount: Math.abs(amount as number),
      category,
      description,
      recurring: recurring || false,
      date: today,
      message: type === 'expense'
        ? `💳 Logged: $${Math.abs(amount as number)} on ${category} (${description})`
        : `💵 Income logged: $${Math.abs(amount as number)} (${description})`,
    };
  },
});
