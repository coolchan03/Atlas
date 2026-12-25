'use strict';
/**
 * Expected attribution for every bundled skill pack JSON under src/skills/packs.
 * Mirrors src/skills/packs/ATTRIBUTION.md. The license inventory verifies that each pack file is listed here,
 * that declared LICENSE files exist, and that packs without an upstream license stay visible as open findings.
 */
module.exports = {
  schemaVersion: 1,
  packs: [
    { file: 'lead-finder.json', title: 'Lead finder', source: 'https://github.com/alexgodlewski/ai-skills/tree/main/claude/lead-finder', license: 'MIT', licenseFile: 'LICENSE-ai-skills.txt' },
    { file: 'social.json', title: 'Social media skills', source: 'https://github.com/social-media-skills/skills', license: 'MIT', licenseFile: 'LICENSE-social-media-skills.txt' },
    { file: 'sellbird.json', title: 'Sellbird sales playbooks', source: 'https://github.com/ethanplusai/sellbird', license: 'AGPL-3.0', licenseFile: 'LICENSE-sellbird.txt' },
    { file: 'easel.json', title: 'Easel content skills', source: 'https://github.com/ZJU-REAL/Easel', license: 'Apache-2.0', licenseFile: 'LICENSE-easel.txt' },
    { file: 'easel-shared.json', title: 'Easel shared toolkit', source: 'https://github.com/ZJU-REAL/Easel', license: 'Apache-2.0', licenseFile: 'LICENSE-easel.txt' },
    { file: 'socialcrawl.json', title: 'SocialCrawl data', source: 'https://github.com/socialcrawl/skills', license: 'MIT', licenseFile: 'LICENSE-socialcrawl.txt' },
    { file: 'benai.json', title: 'BenAI skills', source: 'https://github.com/BenAIOS/benai-skills', license: 'MIT', licenseFile: 'LICENSE-benai.txt' },
    { file: 'profilespider.json', title: 'ProfileSpider lead and company research', source: 'https://github.com/spiralcrew-ou/profilespider-agent-skills', license: 'MIT', licenseFile: 'LICENSE-profilespider.txt' },
    { file: 'tidyflow.json', title: 'Tidyflow accounting firm skills', source: 'https://github.com/tidyflowhq/accounting-firm-skills', license: 'MIT', licenseFile: 'LICENSE-tidyflow.txt' },
    { file: 'cpa.json', title: 'AdoptAI CPA skills', source: 'https://github.com/adoptai/cpa-skills', license: 'MIT', licenseFile: 'LICENSE-cpa.txt' },
    { file: 'bookkeeping.json', title: 'Receiptor bookkeeping skills', source: 'https://github.com/Receiptor-AI/bookkeeping-skills', license: 'MIT', licenseFile: 'LICENSE-bookkeeping.txt' },
    { file: 'openaccountant.json', title: 'Open Accountant skills', source: 'https://github.com/openaccountant/skills', license: 'MIT', licenseFile: 'LICENSE-openaccountant.txt' },
    { file: 'financeskills.json', title: 'Finance skills', source: 'https://github.com/GAJETOso/financeskills', license: 'MIT', licenseFile: 'LICENSE-financeskills.txt' },
    { file: 'taxfiler.json', title: 'Tax filer', source: 'https://github.com/chaturchatur/tax-filer', license: 'No license file found upstream', licenseFile: null },
    { file: 'leadresearch.json', title: 'Lead research assistant', source: 'https://github.com/actrun-ai/awesome-agent-skills/blob/master/lead-research-assistant/SKILL.md', license: 'No license file found upstream', licenseFile: null },
    { file: 'b2boutreach.json', title: 'B2B outreach suite', source: 'https://github.com/microsoft/cat-agent-skills/blob/main/submissions/b2b-outreach-suite/SKILL.md', license: 'MIT', licenseFile: 'LICENSE-b2boutreach.txt' },
    { file: 'invoiceorganizer.json', title: 'Invoice organizer', source: 'https://github.com/CommandCodeAI/agent-skills/blob/main/skills/invoice-organizer/SKILL.md', license: 'MIT', licenseFile: 'LICENSE-invoiceorganizer.txt' },
  ],
};
