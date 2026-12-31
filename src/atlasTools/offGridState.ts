import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NETWORK_TOOLS as POLICY_NETWORK_TOOLS, SEND_TOOLS } from '../services/tools/toolPolicy';
import { EXTRA_NETWORK_TOOLS } from '../services/tools/extraPolicy';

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

/** Internet tools the risk policy files under another class (GitHub, mail, digests). */
const OTHER_NETWORK_TOOLS = ['browse_autofill', 'github_repos', 'github_list', 'github_read', 'github_write', 'github_prs', 'github_open_pr', 'github_merge_pr', 'github_workflows', 'github_run_workflow', 'github_runs', 'morning_digest', 'github_account_repos', 'github_create_repo', 'github_status', 'github_download', 'github_pull', 'github_upload', 'github_publish', 'find_leads', 'email'];

/** Tools that need the internet; they are not offered to the model while off-grid mode is on. */
export const NETWORK_TOOLS: string[] = [...new Set([...POLICY_NETWORK_TOOLS, ...SEND_TOOLS, ...EXTRA_NETWORK_TOOLS, ...OTHER_NETWORK_TOOLS])];
