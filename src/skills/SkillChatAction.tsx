/** Starts a chat that uses this skill. */
import React from 'react';
import { ChatLink } from '../connect/ChatLink';

export const SkillChatAction: React.FC<{ name: string; testID: string }> = ({ name, testID }) => (
  <ChatLink starter={`/${name} `} tools={['activate_skill']} testID={testID} label={`Use ${name} in a chat`} />
);
