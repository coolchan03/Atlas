/**
 * The widget preview you can touch. A tap picks the layer under the finger and tries its tap: a switch tap (toggle, cycle, set)
 * changes the preview the way it will change the widget; anything else is named, since it opens on the phone. Drag a picked
 * layer to move it, and pinch with two fingers to make it bigger or smaller. A move or a pinch is saved once, when the finger
 * lifts, so one undo takes it back.
 */
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { useTheme } from '../../theme';
import { CanvasPreview } from './CanvasPreview';
import { liveLayer } from './CanvasPreview';
import { eachDrawn, type CanvasRender } from './resolveCanvas';
import { applySwitch, isSwitchTap, movedBy, resizedBy, spread, tapAt, topAt, type Point } from './canvasStage';
import type { CanvasDesign } from './canvasDesign';
import type { FormulaContext } from './values';

interface Props {
  design: CanvasDesign;
  render: CanvasRender;
  ctx: FormulaContext;
  width: number;
  selected: number | null;
  onSelect: (index: number | null) => void;
  onChange: (index: number, patch: Record<string, unknown>) => void;
  onNote: (note: string) => void;
}

interface Gesture { start: Point; moved: boolean; pinch0: number | null; factor: number; dx: number; dy: number }

const touchPoints = (e: GestureResponderEvent): Point[] => e.nativeEvent.touches.map((t) => ({ x: t.pageX, y: t.pageY }));

export const CanvasStage: React.FC<Props> = ({ design, render, ctx, width, selected, onSelect, onChange, onNote }) => {
  const { colors } = useTheme();
  const [values, setValues] = useState<Record<string, string>>({});
  const [live, setLive] = useState<{ dx: number; dy: number; factor: number } | null>(null);
  const scale = width / render.w;
  const previewCtx = useMemo(() => ({ ...ctx, globals: { ...(ctx.globals ?? {}), ...values } }), [ctx, values]);
  const drawn = useMemo(() => eachDrawn(design, previewCtx).map((l) => (l ? liveLayer(l, previewCtx) : null)), [design, previewCtx]);
  const g = useRef<Gesture>({ start: { x: 0, y: 0 }, moved: false, pinch0: null, factor: 1, dx: 0, dy: 0 });
  // The handlers read these through a ref, since PanResponder is made once.
  const now = useRef({ drawn, selected, design, scale, values });
  now.current = { drawn, selected, design, scale, values };

  const tapped = (p: Point): void => {
    const { drawn: d, design: des, values: v } = now.current;
    const hit = topAt(d, p);
    onSelect(hit);
    const tap = tapAt(d, p, des.tap);
    if (isSwitchTap(tap)) { setValues(applySwitch({ ...Object.fromEntries(des.globals.map((x) => [x.name, x.value])), ...v }, des.globals, tap as string)); return; }
    if (tap) onNote(`On the widget this tap does: ${tap}`);
  };

  const responder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      g.current = { start: { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY }, moved: false, pinch0: null, factor: 1, dx: 0, dy: 0 };
    },
    onPanResponderMove: (e, s) => {
      const { selected: sel, scale: k } = now.current;
      const pts = touchPoints(e);
      if (pts.length >= 2) {
        const d = spread(pts[0], pts[1]);
        if (g.current.pinch0 === null) g.current.pinch0 = d;
        g.current.factor = d / (g.current.pinch0 || d);
      } else {
        g.current.dx = s.dx / k;
        g.current.dy = s.dy / k;
      }
      if (Math.abs(s.dx) + Math.abs(s.dy) > 6 || pts.length >= 2) g.current.moved = true;
      if (sel !== null && g.current.moved) setLive({ dx: g.current.dx, dy: g.current.dy, factor: g.current.factor });
    },
    onPanResponderRelease: () => {
      const { selected: sel, scale: k, design: des } = now.current;
      setLive(null);
      if (!g.current.moved) { tapped({ x: g.current.start.x / k, y: g.current.start.y / k }); return; }
      const layer = sel !== null ? des.layers[sel] : undefined;
      if (!layer || sel === null) return;
      const moved = movedBy(layer, g.current.dx, g.current.dy);
      const sized = g.current.factor !== 1 ? resizedBy({ ...layer, ...moved }, g.current.factor) : moved;
      onChange(sel, sized);
    },
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  const box = selected !== null ? drawn[selected] : null;
  const f = live?.factor ?? 1;
  const outline = box ? {
    left: (box.x + (live?.dx ?? 0) - (box.w * (f - 1)) / 2) * scale, top: (box.y + (live?.dy ?? 0) - (box.h * (f - 1)) / 2) * scale,
    width: box.w * f * scale, height: box.h * f * scale, borderColor: colors.primary,
  } : null;

  return (
    <View style={{ width, height: (width * render.h) / render.w }} {...responder.panHandlers} testID="canvas-stage">
      <CanvasPreview render={render} ctx={previewCtx} width={width} />
      {outline && <View pointerEvents="none" style={[styles.outline, outline]} testID="canvas-stage-selected" />}
    </View>
  );
};

const styles = StyleSheet.create({
  outline: { position: 'absolute', borderWidth: 1, borderStyle: 'dashed' },
});
