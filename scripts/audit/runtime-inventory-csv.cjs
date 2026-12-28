'use strict';
/** CSV ledger for the runtime inventory (kept separate so each audit file stays under the lint size limit). */
const { moduleOf, actionImplementation, routeImplementation } = require('./runtime-inventory-scan.cjs');

const CSV_COLUMNS = [
  'row_id', 'kind', 'route_or_target', 'label', 'expected_user_intent', 'handler', 'state_mutation', 'downstream_tool',
  'host_capability', 'required_permissions', 'expected_result', 'actual_result', 'error_result', 'cancellation',
  'persistence', 'repeat_test', 'evidence', 'windows', 'android', 'web', 'q1_user_expectation', 'q2_source_and_function',
  'q3_dependency_closure', 'timestamp', 'commit', 'model_or_os', 'dependencies', 'before_state', 'after_state', 'logs',
  'screenshots', 'verified_outcome',
  // Phase 1 coverage ledger: implementation is kept separate from verification. Every verification
  // cell starts untested / UNVERIFIED until a real device, Windows or browser run records evidence.
  'platform_restrictions', 'entry_point', 'prerequisites', 'test_id', 'responsible_module', 'implementation',
  'verification', 'last_run', 'runtime_reached',
];

function csvCell(value) {
  const text = String(value == null ? '' : value).replace(/\r?\n/g, ' ');
  return /[",]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function ledgerMeta(inv) {
  return {
    timestamp: inv.generatedAt || 'not-recorded', commit: inv.commit || 'not-recorded', model_or_os: 'UNVERIFIED',
    dependencies: 'UNVERIFIED', before_state: 'UNVERIFIED', after_state: 'UNVERIFIED', logs: 'NONE', screenshots: 'NONE',
    verified_outcome: 'UNVERIFIED', platform_restrictions: 'UNVERIFIED', entry_point: 'UNVERIFIED', prerequisites: 'UNVERIFIED',
    test_id: 'UNVERIFIED', responsible_module: 'UNVERIFIED', implementation: 'UNVERIFIED', verification: 'untested',
    last_run: 'NEVER', runtime_reached: 'UNVERIFIED',
  };
}

function makeUnverified(meta) {
  return (kind, target, label) => Object.assign({}, meta, {
    kind, route_or_target: target, label, expected_user_intent: 'UNVERIFIED', handler: 'UNVERIFIED', state_mutation: 'UNVERIFIED',
    downstream_tool: 'UNVERIFIED', host_capability: 'UNVERIFIED', required_permissions: 'UNVERIFIED', expected_result: 'UNVERIFIED',
    actual_result: 'UNVERIFIED', error_result: 'UNVERIFIED', cancellation: 'UNVERIFIED', persistence: 'UNVERIFIED', repeat_test: 'UNVERIFIED',
    evidence: 'NONE', windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED', q1_user_expectation: 'UNVERIFIED',
    q2_source_and_function: 'UNVERIFIED', q3_dependency_closure: 'UNVERIFIED',
  });
}

function pushRoutes(inv, push, unverified) {
  for (const route of inv.routes) {
    push(Object.assign({}, unverified('screen', route.route, route.route), {
      entry_point: route.route, responsible_module: moduleOf(route.file), implementation: route.implementation || routeImplementation(route),
      prerequisites: 'Registered in AppNavigator', runtime_reached: route.runtimeReached || 'UNVERIFIED',
    }));
  }
}

function pushToolsAndSkills(inv, push, unverified) {
  const handlers = inv.toolHandlers || [];
  for (const tool of inv.tools) {
    push(Object.assign({}, unverified('tool', tool, tool), {
      entry_point: 'Chat composer / tool executor', prerequisites: 'Declared in src/platform/toolManifest.ts',
      responsible_module: 'src/services/tools', implementation: handlers.includes(tool) ? 'implemented' : 'partial',
    }));
  }
  for (const name of inv.skills.builtin) {
    push(Object.assign({}, unverified('skill', name, name), {
      entry_point: 'Chat / agent skill runner', prerequisites: 'Skill body loaded from src/skills',
      responsible_module: 'src/skills', implementation: 'implemented',
    }));
  }
  for (const pack of inv.skills.packs.packs) {
    push(Object.assign({}, unverified('skill-pack', `pack:${pack.file}`, `${pack.count} skills`), {
      entry_point: 'Chat / agent skill runner', prerequisites: `Pack file src/skills/packs/${pack.file}`, responsible_module: 'src/skills/packs',
      implementation: 'implemented',
    }));
  }
  for (const skill of (inv.skills.packs.skills || [])) {
    push(Object.assign({}, unverified('skill:pack', `pack:${skill.file}#${skill.name}`, skill.name), {
      entry_point: 'Chat / agent skill runner', prerequisites: `Pack file src/skills/packs/${skill.file}`,
      responsible_module: 'src/skills/packs', implementation: skill.hasBody ? 'implemented' : 'missing',
      expected_user_intent: skill.description || 'UNVERIFIED',
    }));
  }
}

function pushActions(inv, meta, push) {
  for (const action of inv.actions) {
    push(Object.assign({}, meta, {
      kind: `action:${action.kind}`, route_or_target: action.route, label: action.label, expected_user_intent: action.intent,
      handler: `${action.file}:${action.line} ${action.prop} ${action.handler}`, state_mutation: 'UNVERIFIED', downstream_tool: 'UNVERIFIED',
      host_capability: 'UNVERIFIED', required_permissions: 'UNVERIFIED', expected_result: 'UNVERIFIED', actual_result: 'UNVERIFIED',
      error_result: 'UNVERIFIED', cancellation: 'UNVERIFIED', persistence: 'UNVERIFIED', repeat_test: 'UNVERIFIED', evidence: 'NONE',
      windows: 'UNVERIFIED', android: 'UNVERIFIED', web: 'UNVERIFIED', q1_user_expectation: 'UNVERIFIED',
      q2_source_and_function: 'UNVERIFIED', q3_dependency_closure: 'UNVERIFIED',
      entry_point: `${action.route} · ${action.label}`, test_id: action.testId || 'UNVERIFIED',
      responsible_module: moduleOf(action.file), implementation: action.implementation || actionImplementation(action.handler),
    }));
  }
}

function pushOtherInventory(inv, push, unverified) {
  for (const channel of inv.ipc.handlers) {
    push(Object.assign({}, unverified('ipc-handler', channel, channel), {
      host_capability: 'Windows desktop only', platform_restrictions: 'Windows desktop only',
      entry_point: `Windows IPC: ${channel}`, responsible_module: 'desktop', implementation: 'implemented',
    }));
  }
  for (const shortcut of inv.keyboardShortcuts) {
    push(Object.assign({}, unverified('keyboard-shortcut', shortcut.combo, shortcut.action), {
      entry_point: `Keyboard: ${shortcut.combo}`, responsible_module: 'src/navigation/keyboardShortcuts.ts', implementation: 'implemented',
    }));
  }
  for (const agent of (inv.agents || [])) {
    push(Object.assign({}, unverified(agent.kind === 'pal' ? 'pal-default' : 'agent-default', agent.id, agent.name), {
      entry_point: 'Chat / Agents picker', prerequisites: 'Built-in default in src/stores/agentStore.ts',
      responsible_module: 'src/stores/agentStore.ts', implementation: agent.implementation || 'implemented',
    }));
  }
  for (const widget of (inv.widgets || [])) {
    push(Object.assign({}, unverified('widget', widget.id, widget.name), {
      entry_point: widget.kind === 'home-widget-action' ? 'Home widget picker' : 'Workspace widget host / chat card',
      prerequisites: 'UNVERIFIED', responsible_module: moduleOf(widget.file), implementation: widget.implementation || 'implemented',
    }));
  }
  for (const item of (inv.menus || [])) {
    push(Object.assign({}, unverified('menu', `${item.menu} > ${item.label}`, item.label), {
      handler: `${item.file}${item.line ? `:${item.line}` : ''} ${item.action}`, host_capability: item.platformRestrictions === 'Windows desktop only' ? 'Windows desktop only' : 'UNVERIFIED',
      platform_restrictions: item.platformRestrictions || 'UNVERIFIED', entry_point: item.entryPoint || 'UNVERIFIED',
      responsible_module: item.file === 'desktop/lib/applicationMenu.cjs' ? 'desktop' : moduleOf(item.file), implementation: 'implemented',
    }));
  }
}

function inventoryToCsv(inv) {
  const rows = [CSV_COLUMNS];
  const meta = ledgerMeta(inv);
  const unverified = makeUnverified(meta);
  let index = 0;
  const push = (obj) => {
    index += 1;
    const record = Object.assign({}, obj, { row_id: `ROW-${String(index).padStart(5, '0')}` });
    rows.push(CSV_COLUMNS.map((col) => record[col]));
  };
  pushRoutes(inv, push, unverified);
  pushToolsAndSkills(inv, push, unverified);
  pushActions(inv, meta, push);
  pushOtherInventory(inv, push, unverified);
  return `${rows.map((row) => row.map(csvCell).join(',')).join('\n')}\n`;
}

module.exports = { CSV_COLUMNS, csvCell, inventoryToCsv };
