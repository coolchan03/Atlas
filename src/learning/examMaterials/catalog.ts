/**
 * Open and legally accessible study sources for the Learn hub (Stage 3, S3-03).
 *
 * This is a small, hand-checked catalog. Each entry names the real license or terms, what attribution it asks for, and
 * whether it is openly licensed. Licenses and terms can change: the screen and every suggestion tell the person to read
 * the license on the source page before copying or sharing. No pirated textbook sites, no scraped question banks.
 */
export type ExamSourceKind = 'open-textbook' | 'open-course' | 'public-domain' | 'reference' | 'free-course';
export type ExamLevel = 'school' | 'college' | 'professional' | 'general';

export interface ExamSource {
  id: string;
  title: string;
  organization: string;
  url: string;
  kind: ExamSourceKind;
  /** Short, plain name of the license or terms, as shown on the source. */
  license: string;
  /** True only when the source is openly licensed or public domain. Free-to-view but copyrighted sources are false. */
  openLicense: boolean;
  /** What the person must credit when they reuse the material. */
  attribution: string;
  /** Practical limits and what to check on the source page. */
  termsNote: string;
  subjects: string[];
  levels: ExamLevel[];
  description: string;
}

export const EXAM_LEVEL_LABEL: Record<ExamLevel, string> = {
  school: 'School',
  college: 'College',
  professional: 'Professional exam',
  general: 'General',
};

export const SOURCE_KIND_LABEL: Record<ExamSourceKind, string> = {
  'open-textbook': 'Open textbook',
  'open-course': 'Open course',
  'public-domain': 'Public domain',
  reference: 'Reference',
  'free-course': 'Free to view',
};

export const LICENSE_WARNING =
  'Licenses and terms can change. Read the license on the source page before you copy, share or download anything. Atlantis opens the page only; it does not download or scrape it.';

export const EXAM_SOURCES: ExamSource[] = [
  {
    id: 'openstax',
    title: 'OpenStax',
    organization: 'Rice University',
    url: 'https://openstax.org/',
    kind: 'open-textbook',
    license: 'CC BY 4.0 for most books; some titles use CC BY-NC-SA 4.0 or another Creative Commons license. Check the license on the book page.',
    openLicense: true,
    attribution: 'Credit the book authors and OpenStax, and keep the license notice with any copy you share.',
    termsNote: 'Peer-reviewed college and high school textbooks. Some books have a noncommercial or share-alike term. Read the license line on each book before you copy it.',
    subjects: ['Math', 'Science', 'Social sciences', 'Business', 'Humanities', 'Nursing', 'Economics', 'Statistics'],
    levels: ['school', 'college', 'general'],
    description: 'Free, peer-reviewed textbooks for college and advanced school subjects.',
  },
  {
    id: 'mit-ocw',
    title: 'MIT OpenCourseWare',
    organization: 'Massachusetts Institute of Technology',
    url: 'https://ocw.mit.edu/',
    kind: 'open-course',
    license: 'CC BY-NC-SA 4.0 for most course materials. Some third-party items are excluded or carry their own terms.',
    openLicense: true,
    attribution: 'Credit MIT and the course authors. Use noncommercial only, and share adaptations under the same license.',
    termsNote: 'Lecture notes, problem sets, exams and some videos. Check the course page for excluded third-party material before you share a copy.',
    subjects: ['Engineering', 'Computer science', 'Math', 'Physics', 'Chemistry', 'Biology', 'Economics', 'Humanities'],
    levels: ['college', 'general'],
    description: 'Course notes, problem sets and exams from real MIT courses.',
  },
  {
    id: 'libretexts',
    title: 'LibreTexts',
    organization: 'LibreTexts project (University of California, Davis and partners)',
    url: 'https://libretexts.org/',
    kind: 'open-textbook',
    license: 'Creative Commons licenses vary by book, commonly CC BY-NC-SA 4.0. Check each book.',
    openLicense: true,
    attribution: 'Credit the book authors and editors, and follow the exact license shown on that book.',
    termsNote: 'Many subject libraries and shorter books. Each book has its own license and attribution line.',
    subjects: ['Math', 'Chemistry', 'Biology', 'Physics', 'Engineering', 'Statistics', 'Social sciences', 'Medicine'],
    levels: ['school', 'college', 'general'],
    description: 'Open textbooks and course notes across many subjects, each with its own license.',
  },
  {
    id: 'project-gutenberg',
    title: 'Project Gutenberg',
    organization: 'Project Gutenberg Literary Archive Foundation',
    url: 'https://www.gutenberg.org/',
    kind: 'public-domain',
    license: 'Public domain in the United States for most eBooks. Some titles carry restrictions, and rules differ outside the United States.',
    openLicense: true,
    attribution: 'Public domain in the US does not require credit, but keep the Project Gutenberg header and terms when you share a file.',
    termsNote: 'Check the eBook page for the US public-domain statement and any special terms. Follow your own country\'s copyright law.',
    subjects: ['Literature', 'History', 'Philosophy', 'Language', 'Reading comprehension'],
    levels: ['school', 'college', 'general'],
    description: 'Classic books and primary texts in the public domain.',
  },
  {
    id: 'wikipedia',
    title: 'Wikipedia',
    organization: 'Wikimedia Foundation',
    url: 'https://www.wikipedia.org/',
    kind: 'reference',
    license: 'CC BY-SA 4.0 for most article text. Images and other files often use a different license.',
    openLicense: true,
    attribution: 'Credit the article authors and link to the article and the license. Share adaptations under the same license.',
    termsNote: 'Good for an overview and to find primary sources, not as a primary citation. Check each image license separately.',
    subjects: ['All subjects', 'Reference', 'History', 'Science', 'Language'],
    levels: ['school', 'college', 'professional', 'general'],
    description: 'Free encyclopedia for quick background and source finding.',
  },
  {
    id: 'phet',
    title: 'PhET Interactive Simulations',
    organization: 'University of Colorado Boulder',
    url: 'https://phet.colorado.edu/',
    kind: 'open-course',
    license: 'CC BY 4.0 for most simulations. Some third-party content is excluded and may have other terms.',
    openLicense: true,
    attribution: 'Credit PhET Interactive Simulations, University of Colorado Boulder, and the simulation authors.',
    termsNote: 'Read the terms for the exact simulation. Some activities shared by teachers have their own licenses.',
    subjects: ['Physics', 'Chemistry', 'Math', 'Biology', 'Earth science'],
    levels: ['school', 'college', 'general'],
    description: 'Interactive science and math simulations for practice and demonstrations.',
  },
  {
    id: 'nasa',
    title: 'NASA',
    organization: 'National Aeronautics and Space Administration (United States)',
    url: 'https://www.nasa.gov/',
    kind: 'public-domain',
    license: 'Public domain as a US government work for most NASA material. The NASA logo, some images and third-party items are restricted.',
    openLicense: true,
    attribution: 'NASA credit is requested; follow the NASA media usage guidelines and credit authors or centers where listed.',
    termsNote: 'Check the NASA media usage guidelines and the page for third-party credits before you reuse an image or text.',
    subjects: ['Astronomy', 'Physics', 'Earth science', 'Engineering', 'Math'],
    levels: ['school', 'college', 'general'],
    description: 'Public-domain science material, mission data and images from NASA.',
  },
  {
    id: 'bls',
    title: 'U.S. Bureau of Labor Statistics',
    organization: 'U.S. Department of Labor',
    url: 'https://www.bls.gov/',
    kind: 'public-domain',
    license: 'Public domain as a US federal government work. Some third-party material and logos may be restricted.',
    openLicense: true,
    attribution: 'Credit the Bureau of Labor Statistics as the source when you reuse its data or text.',
    termsNote: 'Check the BLS copyright and linking page for the exact data series, and keep the release date and units with any figure.',
    subjects: ['Economics', 'Statistics', 'Business', 'Labor studies', 'Data analysis'],
    levels: ['college', 'professional', 'general'],
    description: 'Official US labor and price statistics for economics and statistics study.',
  },
  {
    id: 'khan-academy',
    title: 'Khan Academy',
    organization: 'Khan Academy',
    url: 'https://www.khanacademy.org/',
    kind: 'free-course',
    license: 'Free to view under Khan Academy\'s Terms of Service. Content is copyrighted by Khan Academy and is not openly licensed for copying.',
    openLicense: false,
    attribution: 'Link to the Khan Academy page. Do not copy, republish or download its lessons without written permission.',
    termsNote: 'Free access, not open license. Read your use in the Khan Academy Terms of Service before you reuse anything.',
    subjects: ['Math', 'Science', 'Economics', 'History', 'Computer science', 'Test prep'],
    levels: ['school', 'college', 'general'],
    description: 'Free lessons and practice videos. Free to view on their site, not openly licensed.',
  },
];

export const EXAM_SOURCE_TYPES: Array<{ id: ExamSourceKind | 'all'; label: string }> = [
  { id: 'all', label: 'All sources' },
  { id: 'open-textbook', label: 'Open textbooks' },
  { id: 'open-course', label: 'Open courses' },
  { id: 'public-domain', label: 'Public domain' },
  { id: 'reference', label: 'Reference' },
  { id: 'free-course', label: 'Free to view' },
];

/** All subject names in the catalog, sorted and without repeats. */
export function sourceSubjects(catalog: ExamSource[] = EXAM_SOURCES): string[] {
  return [...new Set(catalog.flatMap((source) => source.subjects))].sort((a, b) => a.localeCompare(b));
}

/** Normalizes a URL for comparison: lowercase host, no trailing slash, no fragment. Returns null for non-https links. */
export function normalizeSourceUrl(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'https:') return null;
    url.hash = '';
    const path = url.pathname.replace(/\/+$/, '');
    return `${url.protocol}//${url.host.toLowerCase()}${path}${url.search}`;
  } catch {
    return null;
  }
}

/** Finds the real catalog entry for a URL. Only exact https addresses listed in the catalog match. */
export function sourceForUrl(raw: string, catalog: ExamSource[] = EXAM_SOURCES): ExamSource | undefined {
  const wanted = normalizeSourceUrl(raw);
  if (!wanted) return undefined;
  return catalog.find((source) => normalizeSourceUrl(source.url) === wanted);
}
