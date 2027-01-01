import { googleConnector } from './firstParty/google';
import { microsoftConnector } from './firstParty/microsoft';
import { slackConnector } from './firstParty/slack';
import { notionConnector } from './firstParty/notion';
import { jiraConnector } from './firstParty/jira';
import { linearConnector } from './firstParty/linear';
import { githubConnector } from './firstParty/github';
import { gitlabConnector } from './firstParty/gitlab';
import { connectorById, type ConnectorAction, type ConnectorDefinition, type ConnectorId } from './types';

export const CONNECTORS: readonly ConnectorDefinition[] = [
  googleConnector, microsoftConnector, slackConnector, notionConnector,
  jiraConnector, linearConnector, githubConnector, gitlabConnector,
];

export interface ConnectorCatalogInfo {
  id: ConnectorId;
  name: string;
  description: string;
  dataNote: string;
  scopes: readonly string[];
  actions: ReadonlyArray<{ id: string; name: string; risk: ConnectorAction['risk']; scopes: readonly string[] }>;
}

export const CONNECTOR_CATALOG: readonly ConnectorCatalogInfo[] = CONNECTORS.map((connector) => ({
  id: connector.id,
  name: connector.name,
  description: connector.description,
  dataNote: connector.dataNote,
  scopes: connector.oauth.scopes,
  actions: connector.actions.map((action) => ({ id: action.id, name: action.name, risk: action.risk, scopes: action.scopes })),
}));

export function connectorDefinition(id: ConnectorId): ConnectorDefinition {
  return connectorById(CONNECTORS, id);
}

export function connectorAction(id: ConnectorId, actionId: string): ConnectorAction {
  const action = connectorDefinition(id).actions.find((item) => item.id === actionId);
  if (!action) throw new Error(`No action ${actionId} exists for connector ${id}.`);
  return action;
}

/** Splits a token scope string into granted scopes; undefined means the provider did not report scopes. */
export function grantedScopes(scope: string | undefined): string[] | undefined {
  const list = scope?.split(/\s+/).map((item) => item.trim()).filter(Boolean) ?? [];
  return list.length ? list : undefined;
}
