/** The letter as it will be saved. With dragging on, a drag moves the words. */
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { PAGE, clampLayout, letterSvg, type Layout, type Paper } from './letterSvg';

interface Props {
  input: { text: string; paper: Paper; layout: Layout; picture?: string; stickers?: string[] };
  width: number;
  /** While off, touches pass to the screen so it scrolls. */
  draggable: boolean;
  style?: StyleProp<ViewStyle>;
  onPlace: (layout: Layout) => void;
  svgRef: React.RefObject<any>;
}

export const LetterPage: React.FC<Props> = ({ input, width, draggable, style, onPlace, svgRef }) => {
  const height = (width * PAGE.height) / PAGE.width;
  // Where the finger has moved to; saved once, when it lifts.
  const [drag, setDrag] = useState<Layout | null>(null);
  const now = useRef({ layout: input.layout, width, height, onPlace });
  now.current = { layout: input.layout, width, height, onPlace };
  const responder = useMemo(() => {
    const moved = (dx: number, dy: number) => clampLayout({ ...now.current.layout, x: now.current.layout.x + (dx / now.current.width) * 100, y: now.current.layout.y + (dy / now.current.height) * 100 });
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => setDrag(moved(g.dx, g.dy)),
      onPanResponderRelease: (_e, g) => { setDrag(null); if (g.dx || g.dy) now.current.onPlace(moved(g.dx, g.dy)); },
      onPanResponderTerminate: () => setDrag(null),
    });
  }, []);
  const { xml } = letterSvg({ ...input, layout: drag ?? input.layout });
  return (
    <View style={style} testID="letter-preview" {...(draggable ? responder.panHandlers : {})}>
      <SvgXml xml={xml} width={width} height={height} {...{ ref: svgRef }} />
    </View>
  );
};
