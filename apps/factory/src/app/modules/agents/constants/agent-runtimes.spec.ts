import {
  RUNTIME_PROTOCOL,
  resolveBuilderRuntime,
  runtimesFor,
} from './agent-runtimes';

describe('agent runtimes', () => {
  it('pairs each runtime with the one protocol it can drive', () => {
    expect(RUNTIME_PROTOCOL).toEqual({
      'claude-code': 'anthropic-messages',
      codex: 'openai-chat',
    });
    expect(runtimesFor('anthropic-messages')).toEqual(['claude-code']);
    expect(runtimesFor('openai-chat')).toEqual(['codex']);
  });

  it('picks the runtime that suits the protocol when none is configured', () => {
    expect(resolveBuilderRuntime('anthropic-messages', null)).toBe(
      'claude-code',
    );
    expect(resolveBuilderRuntime('openai-chat', undefined)).toBe('codex');
  });

  it('keeps a configured runtime only when it suits the protocol', () => {
    expect(resolveBuilderRuntime('openai-chat', 'codex')).toBe('codex');
    expect(resolveBuilderRuntime('openai-chat', 'claude-code')).toBeNull();
  });
});
