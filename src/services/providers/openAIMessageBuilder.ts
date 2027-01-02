/**
 * OpenAI-Compatible Provider — message builder
 * Converts app Message[] to OpenAI chat message format
 */
import type { Message } from '../../types';
import type { GenerationOptions, ProviderCapabilities } from './types';
import type { OpenAIChatMessage, OpenAIContentPart, OpenAIToolCall } from './openAICompatibleTypes';
import { imageToBase64DataUrl } from '../httpClient';
import { useAppStore } from '../../stores/appStore';
import { finalizeModelRequest } from '../promptComposer';
import logger from '../../utils/logger';
import { generateId } from '../../utils/generateId';

/** Build multimodal content array for a vision-capable user message */
async function buildVisionContent(
  msg: Message,
  capabilities: ProviderCapabilities,
): Promise<OpenAIContentPart[]> {
  const content: OpenAIContentPart[] = [{ type: 'text', text: msg.content }];

  if (!capabilities.supportsVision) return content;

  for (const attachment of msg.attachments || []) {
    if (attachment.type === 'image') {
      try {
        const dataUrl = await imageToBase64DataUrl(attachment.uri);
        content.push({ type: 'image_url', image_url: { url: dataUrl } });
      } catch (error) {
        logger.warn('[OpenAIProvider] Failed to encode image:', error);
      }
    }
  }
  return content;
}

/** A tool result that carries a picture (a screen screenshot) goes as the next user message: OpenAI tool content is text only. */
async function buildToolImageMessage(msg: Message): Promise<OpenAIChatMessage | null> {
  const images = (msg.attachments || []).filter(a => a.type === 'image');
  if (!images.length) return null;
  const content: OpenAIContentPart[] = [{ type: 'text', text: `Picture attached to the ${msg.toolName || 'tool'} result:` }];
  for (const attachment of images) {
    try {
      content.push({ type: 'image_url', image_url: { url: await imageToBase64DataUrl(attachment.uri) } });
    } catch (error) {
      logger.warn('[OpenAIProvider] Failed to encode tool image:', error);
    }
  }
  return content.length > 1 ? { role: 'user', content } : null;
}

/** Build an assistant message with tool calls */
function buildAssistantToolCallMessage(msg: Message): OpenAIChatMessage {
  return {
    role: 'assistant',
    content: msg.content || '',
    tool_calls: (msg.toolCalls || []).map(tc => ({
      id: tc.id || `call_${generateId()}`,
      type: 'function' as const,
      function: { name: tc.name, arguments: tc.arguments },
    })) as OpenAIToolCall[],
  };
}

/**
 * Build OpenAI chat messages from app messages.
 * Handles system, tool, user (with optional vision), and assistant messages.
 */
export async function buildOpenAIMessagesImpl(
  messages: Message[],
  options: GenerationOptions,
  capabilities: ProviderCapabilities,
): Promise<OpenAIChatMessage[]> {
  const openaiMessages: OpenAIChatMessage[] = [];
  // One final boundary for every remote request: exactly one system message, never several system-role messages.
  const fallback = options.systemPrompt || useAppStore.getState().settings.systemPrompt || undefined;
  const finalized = finalizeModelRequest(messages, { provider: 'remote', tools: options.tools ?? 0, ...(fallback ? { fallback } : {}) });

  for (const msg of finalized.messages) {
    if (msg.role === 'system') {
      openaiMessages.push({ role: 'system', content: [{ type: 'text', text: msg.content }] });
      continue;
    }

    if (msg.role === 'tool') {
      // Tool result — wrap as array so models with strict Jinja templates (e.g. qwen3.5)
      // that iterate over message['content'] don't fail on plain strings
      openaiMessages.push({
        role: 'tool',
        content: [{ type: 'text', text: msg.content }],
        tool_call_id: msg.toolCallId || '',
      });
      if (capabilities.supportsVision) {
        const picture = await buildToolImageMessage(msg);
        if (picture) openaiMessages.push(picture);
      }
      continue;
    }

    const hasImages = msg.attachments?.some(a => a.type === 'image');

    if (msg.role === 'user' && hasImages && capabilities.supportsVision) {
      const content = await buildVisionContent(msg, capabilities);
      openaiMessages.push({ role: 'user', content });
    } else if (msg.role === 'assistant' && msg.toolCalls && msg.toolCalls.length > 0) {
      openaiMessages.push(buildAssistantToolCallMessage(msg));
    } else if (msg.role === 'user') {
      // Wrap user content as array — some model templates (e.g. qwen3.5) require
      // message['content'] to be iterable, not a plain string
      openaiMessages.push({ role: 'user', content: [{ type: 'text', text: msg.content }] });
    } else {
      // Assistant text message
      openaiMessages.push({ role: 'assistant', content: msg.content });
    }
  }

  return openaiMessages;
}
