/** Words for Coding mode, matched to what this build can do. */
import { currentTarget, type BuildTarget } from '../platform/featureSupport';

/** One line for Home, the quick add sheet and the tools list. */
export function codingModeSummary(): string {
  return 'The Coder plans, writes, tests and fixes code. It asks before it runs code.';
}

/** The note in the chat header while this is a coding chat. */
export function codingModeBannerNote(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') {
    return 'The Coder works in your project folder: plans big jobs, writes files, runs tests and fixes errors. Commands still ask you first.';
  }
  return 'The Coder plans big jobs, writes files, runs tests in the safe sandbox and fixes errors. It asks before it runs code.';
}

/** Help screen text for Coding mode. */
export function codingHelpBody(target: BuildTarget = currentTarget()): string {
  if (target === 'windows') {
    return 'A coding chat runs with the Coder agent. Tap Coding on Home, or the code button in Chats. The Coder plans big jobs, writes files with coding_task, runs your project tests and commands in the work folder, and fixes what fails. Every command asks you first, and Allow code runs in this chat lets it go ahead. Reverse engineering tools are built in: reverse_engineer reads HAR files and tokens, and capture_api captures a website on this PC.';
  }
  return 'A coding chat runs with the Coder agent. Tap Coding on Home, or the code button in Chats. The Coder plans big jobs, writes files with coding_task, tests code in the safe sandbox with run_code and run_checks, and fixes what fails. It asks before it runs code. Reverse engineering tools are built in: reverse_engineer reads HAR files, tokens and JSON, and identifies files by type.';
}
