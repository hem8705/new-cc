import { describe, it, expect, vi } from 'vitest';
import { Agent } from '../src/agent';
import type { AgentCallbacks } from '../src/agent';
import type { LLMProvider, StreamCallbacks } from '../src/provider';
import type { MessageParam } from '../src/anthropic';
import type { Tool } from '@anthropic-ai/sdk/resources/messages';

function makeCallbacks(overrides: Partial<AgentCallbacks> = {}): AgentCallbacks {
  return {
    onTextChunk: vi.fn(),
    onToolStart: vi.fn(),
    onToolEnd: vi.fn(),
    onTurnEnd: vi.fn(),
    onPermissionRequest: vi.fn().mockResolvedValue(true),
    ...overrides,
  };
}

function makeProvider(responses: Array<{ text: string; stopReason?: string }>): LLMProvider {
  let callCount = 0;
  return {
    async streamMessage(
      _model: string,
      _messages: MessageParam[],
      _tools: Tool[],
      callbacks: StreamCallbacks,
    ) {
      const resp = responses[callCount] ?? responses[responses.length - 1];
      callCount++;
      callbacks.onText(resp.text);
      callbacks.onDone();
      return { stopReason: resp.stopReason ?? 'end_turn', toolUses: [] };
    },
  };
}

describe('Agent', () => {
  it('sends a user message and returns assistant text', async () => {
    const textChunks: string[] = [];
    const callbacks = makeCallbacks({
      onTextChunk: (t) => textChunks.push(t),
    });
    const provider = makeProvider([{ text: 'Hello from assistant' }]);
    const agent = new Agent('test-model', provider, 'claude', 'always-allow', callbacks);

    await agent.send('Hi there');

    expect(textChunks.join('')).toBe('Hello from assistant');
    expect(agent.getHistory()).toHaveLength(2); // user + assistant
  });

  it('accumulates history across multiple turns', async () => {
    const callbacks = makeCallbacks();
    const provider = makeProvider([
      { text: 'First response' },
      { text: 'Second response' },
    ]);
    const agent = new Agent('test-model', provider, 'claude', 'always-allow', callbacks);

    await agent.send('First question');
    await agent.send('Second question');

    // 2 user messages + 2 assistant messages
    expect(agent.getHistory()).toHaveLength(4);
  });

  it('clears history on clearHistory()', async () => {
    const callbacks = makeCallbacks();
    const provider = makeProvider([{ text: 'response' }]);
    const agent = new Agent('test-model', provider, 'claude', 'always-allow', callbacks);

    await agent.send('hi');
    expect(agent.getHistory()).toHaveLength(2);
    agent.clearHistory();
    expect(agent.getHistory()).toHaveLength(0);
  });

  it('switches model', () => {
    const callbacks = makeCallbacks();
    const provider = makeProvider([]);
    const agent = new Agent('model-a', provider, 'claude', 'always-allow', callbacks);
    expect(agent.getModel()).toBe('model-a');
    agent.setModel('model-b');
    expect(agent.getModel()).toBe('model-b');
  });

  it('switches permission mode', () => {
    const callbacks = makeCallbacks();
    const provider = makeProvider([]);
    const agent = new Agent('m', provider, 'claude', 'always-ask', callbacks);
    expect(agent.getPermissionMode()).toBe('always-ask');
    agent.setPermissionMode('always-allow');
    expect(agent.getPermissionMode()).toBe('always-allow');
  });
});
