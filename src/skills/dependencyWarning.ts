import type { SkillCapability } from './skillCapabilities';

/** A plain warning that names the exact missing dependency. Never says a script-backed skill can run. */
export function dependencyWarning(capability: SkillCapability): string {
  const parts: string[] = [];
  if (capability.missingPrograms.length) parts.push(`Expects ${capability.missingPrograms.join(', ')}, which Atlantis cannot run in this session.`);
  if (capability.scripts.length && !capability.scriptsRun) parts.push(`Needs its own script (${capability.scripts.join(', ')}), which Atlantis does not install or run.`);
  if (capability.missingTools.length) parts.push(`Needs app tool ${capability.missingTools.join(', ')} in this chat.`);
  if (capability.missingMcp) parts.push(`Needs an MCP server connection (${capability.mcpServers.join(', ')}).`);
  return parts.join(' ');
}
