import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Off-grid mode: one switch for "no internet, save battery, emergency first".
 *  - Atlas agent becomes active
 *  - internet tools (web search, read web page) are not offered to the model
 *  - low-battery mode is switched on
 *  - the emergency screens use a red-on-black night palette (protects night vision, saves OLED battery)
 */
interface OffGridState {
  on: boolean;
  nightRed: boolean;
  setOn: (v: boolean) => void;
  setNightRed: (v: boolean) => void;
}

export const useOffGrid = create<OffGridState>()(
  persist(
    (set) => ({
      on: false,
      nightRed: false,
      setOn: (on) => set({ on }),
      setNightRed: (nightRed) => set({ nightRed }),
    }),
    { name: 'atlas-off-grid', storage: createJSONStorage(() => AsyncStorage) },
  ),
);

export const offGridOn = (): boolean => useOffGrid.getState().on;

/** Tools that need the internet; they are not offered to the model while off-grid mode is on. */
export const NETWORK_TOOLS = ['web_search', 'x_search', 'agent_reach', 'read_url', 'find_image', 'public_data', 'source_updates', 'add_source', 'case_status', 'browse_open', 'browse_read', 'browse_click', 'browse_type', 'browse_scroll', 'browse_back', 'browse_key', 'browse_tabs', 'browse_autofill', 'github_repos', 'github_list', 'github_read', 'github_write', 'github_prs', 'github_open_pr', 'github_merge_pr', 'github_workflows', 'github_run_workflow', 'github_runs', 'morning_digest', 'github_account_repos', 'github_create_repo', 'github_status', 'github_download', 'github_pull', 'github_upload', 'github_publish', 'standards_check', 'deep_research', 'youtube_transcript', 'save_link', 'vercel_status', 'watch_company', 'watch_youtube_channel', 'find_leads', 'email'];

