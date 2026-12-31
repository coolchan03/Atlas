/** Risk class of the tools in extraTools.ts that are not `write` (toolPolicy.ts reads these). Pure data, so toolPolicy stays light. */
/** Run without a yes: they only read the person's own text and files, or compute. */
export const EXTRA_READ_TOOLS = new Set(['reverse_engineer', 'search_code', 'coding_tasks', 'work_plan', 'search_chats', 'read_tool_output', 'dice_tray', 'canvas_widget_show', 'pdf_form_fields', 'ontology', 'how_to', 'open_screen']);
/** Ask first like any tool that reads the network. */
export const EXTRA_NETWORK_TOOLS = new Set(['vercel_status', 'save_link', 'deep_research', 'watch_company', 'watch_youtube_channel']);
