import React from 'react';
import { ChipPicker } from '../components/GenerationSettingsModal/ChatPickers';
import {
  PROJECT_ANSWER_STYLE_OPTIONS, PROJECT_REPLY_LENGTH_OPTIONS, PROJECT_TEMPERATURE_OPTIONS,
  replyLengthFromOptionId, replyLengthOptionId,
  type ProjectAnswerStyle, type ProjectChatOverrides,
} from './projectChatOverrides';

interface Props {
  value: ProjectChatOverrides;
  onChange: (patch: ProjectChatOverrides) => void;
}

/** Project settings that override the normal chat settings (answer style, reply length, temperature). */
export const ProjectChatOverrideFields: React.FC<Props> = ({ value, onChange }) => (
  <>
    <ChipPicker
      title="Answer style in this project"
      active={value.answerStyle ?? 'default'}
      options={PROJECT_ANSWER_STYLE_OPTIONS}
      onChoose={(id) => onChange({ answerStyle: id === 'default' ? undefined : id as ProjectAnswerStyle })}
    />
    <ChipPicker
      title="Reply length in this project"
      active={replyLengthOptionId(value.replyLength)}
      options={PROJECT_REPLY_LENGTH_OPTIONS}
      onChoose={(id) => onChange({ replyLength: replyLengthFromOptionId(id) })}
    />
    <ChipPicker
      title="Temperature in this project"
      active={value.temperature === undefined ? 'default' : String(value.temperature)}
      options={PROJECT_TEMPERATURE_OPTIONS}
      onChoose={(id) => onChange({ temperature: id === 'default' ? undefined : Number(id) })}
    />
  </>
);
