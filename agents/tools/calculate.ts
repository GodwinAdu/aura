import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'calculate',
  description: 'Perform calculations — math, unit conversions, percentages, tip calculations, mortgage estimates, etc.',
  parameters: {
    expression: {
      type: 'string',
      description: 'Math expression or description (e.g., "15% of 250", "convert 100 USD to EUR", "5.2 * 3.8", "BMI for 180cm 75kg")',
      required: true,
    },
    type: {
      type: 'string',
      description: 'Calculation type: math, percentage, tip, bmi, conversion, mortgage, split-bill',
      required: false,
    },
  },
  execute: async ({ expression, type }, ctx) => {
    ctx.log(`🧮 Calculate: ${expression}`);

    // Safe math evaluation (no eval!)
    try {
      const expr = (expression as string).trim();

      // Percentage: "15% of 250"
      const pctMatch = expr.match(/(\d+(?:\.\d+)?)%\s*of\s*(\d+(?:\.\d+)?)/i);
      if (pctMatch) {
        const pct = parseFloat(pctMatch[1]);
        const base = parseFloat(pctMatch[2]);
        const result = (pct / 100) * base;
        return { expression: expr, result, formatted: `${pct}% of ${base} = ${result.toFixed(2)}` };
      }

      // Tip: "tip on 85" or "20% tip on 85"
      const tipMatch = expr.match(/(\d+(?:\.\d+)?)%?\s*tip\s*(?:on|for)?\s*\$?(\d+(?:\.\d+)?)/i);
      if (tipMatch || type === 'tip') {
        const tipPct = tipMatch ? parseFloat(tipMatch[1]) : 18;
        const bill = tipMatch ? parseFloat(tipMatch[2]) : parseFloat(expr.replace(/[^0-9.]/g, ''));
        const tip = (tipPct / 100) * bill;
        return {
          bill: `$${bill.toFixed(2)}`,
          tipPercentage: `${tipPct}%`,
          tipAmount: `$${tip.toFixed(2)}`,
          total: `$${(bill + tip).toFixed(2)}`,
        };
      }

      // BMI: "bmi 180cm 75kg"
      const bmiMatch = expr.match(/(\d+)\s*cm\s*(\d+)\s*kg/i);
      if (bmiMatch || type === 'bmi') {
        const heightCm = bmiMatch ? parseInt(bmiMatch[1]) : 170;
        const weightKg = bmiMatch ? parseInt(bmiMatch[2]) : 70;
        const heightM = heightCm / 100;
        const bmi = weightKg / (heightM * heightM);
        let category = 'Normal';
        if (bmi < 18.5) category = 'Underweight';
        else if (bmi >= 25) category = 'Overweight';
        else if (bmi >= 30) category = 'Obese';
        return { height: `${heightCm}cm`, weight: `${weightKg}kg`, bmi: bmi.toFixed(1), category };
      }

      // Basic math: try to evaluate simple expressions
      const sanitized = expr.replace(/[^0-9+\-*/().%\s]/g, '');
      if (sanitized && /^[0-9+\-*/().%\s]+$/.test(sanitized)) {
        // Use Function constructor for safe math only (no variables, no assignments)
        const fn = new Function(`return (${sanitized})`);
        const result = fn();
        if (typeof result === 'number' && isFinite(result)) {
          return { expression: sanitized, result, formatted: `${sanitized} = ${result}` };
        }
      }

      return {
        expression: expr,
        note: 'Could not evaluate this expression directly. Please provide a clearer math expression.',
      };
    } catch (err: any) {
      return { error: `Calculation failed: ${err.message}` };
    }
  },
});
