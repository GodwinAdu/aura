import { defineTool } from '@kernova/framework';

export default defineTool({
  name: 'code-helper',
  description: 'Developer utilities — generate code snippets, explain code, suggest fixes, create project structures, and review patterns.',
  parameters: {
    action: {
      type: 'string',
      description: 'Action: "explain", "generate", "review", "fix", "refactor", "test", "document"',
      required: true,
    },
    code: {
      type: 'string',
      description: 'Code to explain, review, fix, or refactor',
      required: false,
    },
    language: {
      type: 'string',
      description: 'Programming language (typescript, python, go, rust, etc.)',
      required: false,
    },
    description: {
      type: 'string',
      description: 'What to generate or what the code should do',
      required: false,
    },
  },
  execute: async ({ action, code, language, description }, ctx) => {
    ctx.log(`💻 Code: ${action} [${language || 'auto'}]`);

    // This tool provides structure for code assistance.
    // The actual code generation/review is done by the LLM via the agent's instructions.
    // This tool structures the request so the agent knows what format to respond in.
    
    switch (action) {
      case 'explain':
        return {
          action: 'explain',
          code: code || '',
          language: language || 'auto-detect',
          instruction: 'Explain this code line by line. Identify: purpose, key patterns, potential issues.',
        };
      
      case 'generate':
        return {
          action: 'generate',
          description: description || '',
          language: language || 'typescript',
          instruction: 'Generate clean, well-commented code for this requirement. Include error handling.',
        };
      
      case 'review':
        return {
          action: 'review',
          code: code || '',
          language: language || 'auto-detect',
          instruction: 'Review this code for: bugs, security issues, performance, readability. Prioritize critical issues.',
        };
      
      case 'fix':
        return {
          action: 'fix',
          code: code || '',
          description: description || '',
          language: language || 'auto-detect',
          instruction: 'Fix the bugs/issues in this code. Explain what was wrong and why the fix works.',
        };
      
      case 'refactor':
        return {
          action: 'refactor',
          code: code || '',
          language: language || 'auto-detect',
          instruction: 'Refactor this code for better readability, maintainability, and performance. Explain trade-offs.',
        };
      
      case 'test':
        return {
          action: 'test',
          code: code || '',
          language: language || 'typescript',
          instruction: 'Generate unit tests for this code. Cover: happy path, edge cases, error cases.',
        };
      
      case 'document':
        return {
          action: 'document',
          code: code || '',
          language: language || 'auto-detect',
          instruction: 'Generate documentation: JSDoc/docstrings, README section, or API docs as appropriate.',
        };
      
      default:
        return { error: `Unknown action: "${action}". Available: explain, generate, review, fix, refactor, test, document` };
    }
  },
});
