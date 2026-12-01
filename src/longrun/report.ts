/** The report of a run as a new file: written beside the documents, shared from there. */
import RNFS from 'react-native-fs';
import { REPORT_NAME } from './folder';
import { reportMarkdown } from './format';
import { useLongRuns } from './store';
import type { LongJob } from './types';

/** A file name in `dir` that is free: "Long run report 2026-12-01.docx", then "... (2).docx". */
async function freeName(dir: string, ext: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10);
  for (let n = 1; ; n += 1) {
    const name = `${REPORT_NAME} ${day}${n > 1 ? ` (${n})` : ''}`;
    if (!(await RNFS.exists(`${dir}/${name}.${ext}`)) && !(await RNFS.exists(`${dir}/${name}.docx`))) return name;
  }
}

/** Writes the report as a Word file and a Markdown copy into `dir`. Returns the Word file's path. */
async function writeReport(job: LongJob, dir: string): Promise<string> {
  const name = await freeName(dir, 'docx');
  const cached: string = await require('../services/docxExport').writeDocx(REPORT_NAME, reportMarkdown(job));
  await RNFS.copyFile(cached, `${dir}/${name}.docx`);
  await RNFS.writeFile(`${dir}/${name}.md`, reportMarkdown(job), 'utf8');
  return `${dir}/${name}.docx`;
}

/**
 * Saves the run's report as a new file: in the folder the run read from, or in the Atlas folder when it read no folder or the folder cannot
 * be written to (a read-only share). Returns the path, or undefined with the run left as it was when neither can be written.
 */
export async function saveReport(job: LongJob): Promise<string | undefined> {
  const atlas = async () => require('../atlasTools/deviceTools').workspaceDir() as Promise<string>;
  if (job.folder) { try { return await writeReport(job, job.folder); } catch { /* the folder is read-only: the Atlas folder takes it */ } }
  try { return await writeReport(job, await atlas()); } catch { return undefined; }
}

/** Shares the saved report (writing it first when the run has none yet). Returns the file. */
export async function exportLongRun(id: string): Promise<string> {
  const job = useLongRuns.getState().jobs.find((j) => j.id === id);
  if (!job) throw new Error('This run is not available any more.');
  let file = job.reportPath;
  if (!file || !(await RNFS.exists(file))) {
    file = await saveReport(job);
    if (!file) throw new Error('There was nowhere to save the file.');
    useLongRuns.getState().put({ ...job, reportPath: file });
  }
  await require('../utils/shareItem').shareItem({ title: REPORT_NAME, file });
  return file;
}
