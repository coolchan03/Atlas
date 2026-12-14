/**
 * Describing a widget in plain words: the model's answer becomes the design (keeping its id, so placed widgets still show it),
 * a reply with stray words around the JSON still works, an unreadable reply gets one more try, and nothing is saved on failure.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { designFromDescription, jsonIn, type Ask } from '../../src/widgets/canvas/canvasDescribe';
import { DescribeWidget } from '../../src/widgets/canvas/DescribeWidget';
import { DEFAULT_CANVAS } from '../../src/widgets/canvas/canvasDesign';

const tiny = JSON.stringify({ id: 'other', name: 'Clock', layers: [{ kind: 'text', text: '$df(HH:mm)$', size: 40 }] });

describe('designFromDescription', () => {
  it('finds the JSON inside a chatty reply and keeps the current id', async () => {
    const ask: Ask = jest.fn().mockResolvedValue(`<think>hmm</think>Here it is:\n\`\`\`json\n${tiny}\n\`\`\`\nEnjoy.`);
    const r = await designFromDescription('a big clock', DEFAULT_CANVAS, ask);
    expect(r.design?.name).toBe('Clock');
    expect(r.design?.id).toBe(DEFAULT_CANVAS.id);
    const [messages] = (ask as jest.Mock).mock.calls[0];
    expect(messages[0].content).toContain('Formula functions:');
    expect(messages[1].content).toContain('Request: a big clock');
  });
  it('asks once more when the first reply has no design, then gives up with a reason', async () => {
    const ask = jest.fn().mockResolvedValueOnce('Sure, I can do that.').mockResolvedValueOnce(tiny);
    expect((await designFromDescription('a clock', DEFAULT_CANVAS, ask)).design?.name).toBe('Clock');
    expect(ask).toHaveBeenCalledTimes(2);
    const never = jest.fn().mockResolvedValue('{ not json }');
    const failed = await designFromDescription('a clock', DEFAULT_CANVAS, never);
    expect(failed.design).toBeUndefined();
    expect(failed.error).toContain('not valid JSON');
    expect(never).toHaveBeenCalledTimes(2);
  });
  it('needs words to work from', async () => {
    const ask = jest.fn();
    expect((await designFromDescription('   ', DEFAULT_CANVAS, ask)).error).toContain('Say what');
    expect(ask).not.toHaveBeenCalled();
    expect(jsonIn('no braces')).toBeNull();
  });
});

describe('DescribeWidget', () => {
  it('saves what the model built and says Undo goes back', async () => {
    const onDesign = jest.fn().mockReturnValue([]);
    const onNote = jest.fn();
    const screen = render(<DescribeWidget design={DEFAULT_CANVAS} onDesign={onDesign} onNote={onNote} ask={async () => tiny} />);
    expect(screen.getByTestId('canvas-describe-go').props.accessibilityState?.disabled).toBe(true);
    fireEvent.changeText(screen.getByTestId('canvas-describe'), 'a big clock');
    fireEvent.press(screen.getByTestId('canvas-describe-go'));
    await waitFor(() => expect(onDesign).toHaveBeenCalled());
    expect(onDesign.mock.calls[0][0].name).toBe('Clock');
    await waitFor(() => expect(onNote).toHaveBeenCalledWith(expect.stringContaining('Undo')));
    expect(screen.getByTestId('canvas-describe').props.value).toBe('');
  });
  it('keeps the words and saves nothing when the model fails', async () => {
    const onDesign = jest.fn();
    const onNote = jest.fn();
    const screen = render(<DescribeWidget design={DEFAULT_CANVAS} onDesign={onDesign} onNote={onNote} ask={async () => 'no idea'} />);
    fireEvent.changeText(screen.getByTestId('canvas-describe'), 'a big clock');
    fireEvent.press(screen.getByTestId('canvas-describe-go'));
    await waitFor(() => expect(onNote).toHaveBeenCalledWith(expect.stringContaining('no design')));
    expect(onDesign).not.toHaveBeenCalled();
    expect(screen.getByTestId('canvas-describe').props.value).toBe('a big clock');
  });
});
