// Small pure helpers of fetch-airllm.mjs, kept apart so they can be tested anywhere (the script itself runs only on Windows).

/** The embeddable Python only reads the folders its python3XX._pth file lists, and does not load installed packages until "import site" is switched on. */
export function patchPth(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '');
  const out = lines.map((l) => (/^#\s*import site\s*$/.test(l) ? 'import site' : l));
  if (!out.some((l) => l.trim() === 'import site')) out.push('import site');
  if (!out.some((l) => /site-packages/i.test(l))) out.splice(out.findIndex((l) => l.trim() === 'import site'), 0, 'Lib\\site-packages');
  return `${out.join('\r\n')}\r\n`;
}

export const embedUrl = (version) => `https://www.python.org/ftp/python/${version}/python-${version}-embed-amd64.zip`;
