import React from 'react';
import { CodeSandboxHost } from './CodeSandboxHost';
import { AgentBrowserHost } from './AgentBrowserHost';
import { ToolApprovalHost } from './ToolApprovalHost';
import { PythonSandboxHost } from './PythonSandboxHost';
import { TypeScriptCompilerHost } from './TypeScriptCompilerHost';
import { HeadlessBrowserHost } from './HeadlessBrowserHost';
import { AgentStatusBanner } from './AgentStatusBanner';
import { ChannelsHost } from '../messaging/channels/ChannelsHost';
import { QuickAskHost } from '../quick/QuickAskHost';

/** Screen-independent hosts that run above the navigator: sandboxes, browsers, agent status and tool approval prompts. */
export const RootHosts: React.FC = () => (
  <>
    <QuickAskHost />
    <CodeSandboxHost />
    <PythonSandboxHost />
    <TypeScriptCompilerHost />
    <HeadlessBrowserHost />
    <AgentBrowserHost />
    <AgentStatusBanner />
    <ToolApprovalHost />
    <ChannelsHost />
  </>
);
