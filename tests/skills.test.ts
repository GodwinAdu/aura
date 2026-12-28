import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseSkill, readSkills, renderSkills } from '../scripts/build-skills.mjs';
import { SKILLS } from '../lib/brain/skills.generated';
import { LOAD_SKILL, PERSONA, loadSkill, skillCatalog } from '../lib/brain/persona';

describe("Aura's skills", () => {
  it('match their SKILL.md folders (run "npm run skills" after editing one)', () => {
    const generated = readFileSync(join(__dirname, '..', 'lib', 'brain', 'skills.generated.ts'), 'utf-8').replace(/\r\n/g, '\n');
    expect(generated).toBe(renderSkills(readSkills()));
  });

  it('list only names and descriptions in the prompt', () => {
    const catalog = skillCatalog();
    expect(catalog).toContain(LOAD_SKILL);
    for (const skill of SKILLS) {
      expect(catalog).toContain(`- ${skill.name}: ${skill.description}`);
      expect(catalog).not.toContain(skill.instructions);
    }
    expect(SKILLS.map((s: { name: string }) => s.name)).toEqual(
      ['career', 'code', 'faith', 'lifestyle', 'money', 'people', 'planning', 'wellbeing', 'writing'],
    );
  });

  it('give a skill its instructions, and name the skills when one is unknown', () => {
    expect(loadSkill('money')).toMatch(/^SKILL: money\n# Money\n/);
    expect(loadSkill(' money ')).toMatch(/^SKILL: money/);
    expect(loadSkill('astrology')).toBe(`No skill called "astrology". Skills: ${SKILLS.map((s: { name: string }) => s.name).join(', ')}`);
  });

  it('keep crisis care in the persona, not only in a skill the model might not load', () => {
    expect(PERSONA).toMatch(/self-harm or a crisis/);
  });

  it('refuse SKILL.md files that break the format', () => {
    expect(() => parseSkill('no frontmatter', 'x')).toThrow(/frontmatter/);
    expect(() => parseSkill('---\nname: Money\ndescription: d\n---\n', 'Money')).toThrow(/invalid name/);
    expect(() => parseSkill('---\nname: money\ndescription: d\n---\n', 'cash')).toThrow(/match its folder/);
    expect(() => parseSkill('---\nname: money\n---\n', 'money')).toThrow(/description/);
    expect(parseSkill('---\nname: money\ndescription: "Budgets: and bills"\n---\nBody', 'money'))
      .toEqual({ name: 'money', description: 'Budgets: and bills', instructions: 'Body' });
  });
});
