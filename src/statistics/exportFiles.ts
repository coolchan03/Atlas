/** Saving regression results as CSV or Excel on the device. No upload happens. */
import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import { xlsxParts } from '../documents/officeCreate';
import { saveToPhone, safeFileName } from '../study/exportFiles';
import { statisticsCsv, statisticsXlsxSheets } from './export';
import type { RegressionResult } from './types';

const MIME_CSV = 'text/csv';
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Save the CSV report where the person chooses. Resolves the saved file name, or null when cancelled. */
export async function saveStatisticsCsv(result: RegressionResult): Promise<string | null> {
  const fileName = safeFileName(`statistics-${result.target}`, 'csv');
  return saveToPhone(fileName, MIME_CSV, (path) => RNFS.writeFile(path, statisticsCsv(result), 'utf8'));
}

/** Build an Excel workbook from the results and save it where the person chooses. */
export async function saveStatisticsXlsx(result: RegressionResult): Promise<string | null> {
  const fileName = safeFileName(`statistics-${result.target}`, 'xlsx');
  const parts = xlsxParts(statisticsXlsxSheets(result));
  return saveToPhone(fileName, MIME_XLSX, async (path) => {
    const temp = `${RNFS.CachesDirectoryPath}/stats-xlsx-${Date.now()}`;
    const built = `${temp}.zip`;
    try {
      for (const [file, content] of Object.entries(parts)) {
        const absolute = `${temp}/${file}`;
        await RNFS.mkdir(absolute.slice(0, absolute.lastIndexOf('/')));
        await RNFS.writeFile(absolute, content, 'utf8');
      }
      await zip(temp, built);
      await RNFS.copyFile(built, path);
    } finally {
      await RNFS.unlink(temp).catch(() => undefined);
      await RNFS.unlink(built).catch(() => undefined);
    }
  });
}
