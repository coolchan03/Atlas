// Text and TextInput for the app's own code on the web. They render react-native-web's until main.tsx hands in the
// versions that follow the chosen font and text size, which the phone gets by patching React Native's modules.
import React from 'react';
import { Text as RNWText, TextInput as RNWTextInput } from 'react-native-web';
import { TextAncestorContext } from './rn-internals';

let TextImpl: any = RNWText;
let InputImpl: any = RNWTextInput;

export function setTextImpl(text: any, input: any): void {
  TextImpl = text;
  InputImpl = input;
}

export const Text: any = React.forwardRef((props: any, ref) => (
  // Text inside Text keeps its parent's family and size, so it has to be able to tell it is nested.
  <TextImpl {...props} ref={ref}>
    {typeof props.children === 'string' ? props.children : <TextAncestorContext.Provider value>{props.children}</TextAncestorContext.Provider>}
  </TextImpl>
));

export const TextInput: any = Object.assign(
  React.forwardRef((props: any, ref) => <InputImpl {...props} ref={ref} />),
  { State: (RNWTextInput as any).State },
);
