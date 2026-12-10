/**
 * Cost and time per chat (Phase 1 item 15): a monthly cap stops remote calls once it is reached.
 * Real path: the generation service dispatches to the active remote model; only the XHR transport is faked, and
 * the test counts the sends that reach it. Prices make the first reply cost more than the cap.
 * Falsify: the same second call goes out once the cap is lifted (0 means no cap).
 */
import { installRemoteModel, installRemoteStream } from '../../harness/remoteHarness';
import { generationService } from '../../../src/services/generationService';
import { useRemoteUsageStore } from '../../../src/stores/remoteUsageStore';
import { RemoteCapReachedError } from '../../../src/services/remoteUsage';
import type { Message } from '../../../src/types';

const SSE = [
  'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
  'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
  'data: [DONE]\n\n',
].join('');

const msg = (id: string): Message => ({ id, role: 'user', content: 'Where is my passport?', timestamp: Date.now() });

describe('remote monthly cap (integration)', () => {
  let sends = 0;

  beforeEach(() => {
    useRemoteUsageStore.setState({
      entries: [],
      // One input token costs one unit, so the 6-token question costs 6 units against a cap of 5.
      settings: { monthlyCap: 5, inputPricePerMTok: 1_000_000, outputPricePerMTok: 0 },
    });
  });

  it('refuses the next remote call once the monthly cap is reached, and sends nothing', async () => {
    await installRemoteModel({ name: 'LM Studio', endpoint: 'http://localhost:1234' });
    installRemoteStream(SSE);
    const BaseXHR = (global as unknown as { XMLHttpRequest: new () => { send(body?: unknown): void } }).XMLHttpRequest;
    (global as unknown as { XMLHttpRequest: unknown }).XMLHttpRequest = class extends BaseXHR {
      send(body?: unknown): void { sends += 1; super.send(body); }
    };

    // First call is under the cap, so it goes out and is logged with its cost and time.
    await generationService.generateRemoteResponse('chat-travel', [msg('m1')]);
    expect(sends).toBe(1);
    const [first] = useRemoteUsageStore.getState().entries;
    expect(first.conversationId).toBe('chat-travel');
    expect(first.costUnits).toBe(6);
    expect(first.durationMs).toBeGreaterThanOrEqual(0);

    // Spend (6) is now at or over the cap (5): the next call is refused before any send.
    await expect(generationService.generateRemoteResponse('chat-travel', [msg('m2')]))
      .rejects.toBeInstanceOf(RemoteCapReachedError);
    expect(sends).toBe(1);

    // Falsify: lift the cap and the same call goes out.
    useRemoteUsageStore.getState().setSettings({ monthlyCap: 0 });
    await generationService.generateRemoteResponse('chat-travel', [msg('m3')]);
    expect(sends).toBe(2);
  });
});
