import { defineTrigger } from '@kernova/framework';
import { gate } from '../../lib/trigger-gates';

export default defineTrigger({
  name: 'financial-awareness',
  description: 'Daily: track spending from receipts, spot unusual charges, remind about bills',
  // Checked every minute; the gate runs it once a day at the time below (a 24h timer would miss it)
  event: '* * * * *',
  agent: 'autopilot',
  when: gate({ trigger: 'financial-awareness', dailyAt: '20:00', quiet: true, autonomy: true, google: true }),
  goal: `Help the user stay on top of their finances by watching their email for financial signals.

1. companion-context with focus "budget, spending goals, bills, subscriptions, financial concerns".

2. Search email for financial items from the last 24 hours:
   gmail action "search" with query "newer_than:1d (receipt OR invoice OR payment OR subscription OR charged OR transaction OR bill)"
   
3. For each financial email found:
   - Extract: amount, merchant/service, date, category
   - Use log-expense tool to record it (if user wants auto-tracking)
   - Categorize: subscription, one-time purchase, bill, refund, unusual charge

4. DETECT PATTERNS & ANOMALIES:
   
   UNUSUAL CHARGES:
   - Amount significantly higher than usual for that merchant
   - New subscription they might not recognize
   - Duplicate charges
   - Charges from unfamiliar merchants
   
   SUBSCRIPTION AWARENESS:
   - "Spotify charged $15.99 — up from $10.99 last month"
   - "Netflix renewed at $22.99"
   - Trial ending reminders (search for "trial ending" or "will be charged")
   
   BILL REMINDERS:
   - Search for upcoming bills in calendar
   - "Rent is due in 3 days"
   - "Credit card payment due tomorrow"
   
   SPENDING INSIGHTS:
   - If log-expense has data: "Spent $340 on dining out this week, vs $200 last week"
   - Monthly spending vs budget (if they set one)

5. WHAT TO SURFACE:
   
   ALWAYS NOTIFY:
   - Unusual/suspicious charges
   - Subscription price increases
   - Bills due within 3 days (if not auto-pay)
   
   WEEKLY SUMMARY (Fridays only):
   - Total spending this week
   - Top categories
   - Comparison to previous week/budget
   
   SAVE SILENTLY:
   - Regular subscription renewals (just log, don't notify)
   - Expected bills that went through
   - Small routine purchases

6. Send ONE notify-user message if needed:
   "💰 Financial update:
   • Unusual: $89 charge from 'XYZ Corp' — don't recognize this one
   • Netflix went up $3/month (now $22.99)
   • Electricity bill due in 2 days ($145)"
   
   For routine financial activity, stay silent.

7. Auto-actions (when permitted):
   - Log expenses automatically
   - Archive financial notification emails
   - Label important bills`,
  priority: 'low',
  cooldown: 12 * 3600_000,
});
