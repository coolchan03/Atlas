/**
 * Fill-in templates: the person fills the boxes and gets finished text. A line is `{{Box name}}`; boxes left empty stay
 * as [Box name], so nothing is made up. Wording to edit, not legal or tax advice.
 */
export interface FillTemplate { id: string; group: string; title: string; body: string }

const t = (group: string, title: string, body: string): FillTemplate => ({ id: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), group, title, body });

export const FILL_TEMPLATES: FillTemplate[] = [
  t('Books and writing', 'Book plan', '# {{Working title}}\n\nReader: {{Who it is for}}\nPromise: {{What the reader gets}}\nLength: {{Target length}}\nFinish by: {{Finish date}}\n\n## Why this book, why me\n{{Why you}}\n\n## Chapters\n{{Chapter list, one per line}}\n\n## Writing schedule\n{{Words or pages a week}}'),
  t('Books and writing', 'Book chapter outline', '# Chapter {{Number}}: {{Title}}\n\nThe one point: {{Main point}}\nOpens with: {{Opening story or question}}\n\n## Sections\n{{Sections, one per line}}\n\n## Evidence and examples\n{{Sources and examples}}\n\nReader does next: {{Action}}'),
  t('Books and writing', 'Fiction story bible', '# {{Title}}\n\nGenre: {{Genre}}\nSetting: {{Setting}}\nMain character: {{Character}}\nThey want: {{Want}}\nIn the way: {{Obstacle}}\nAt stake: {{Stakes}}\n\n## Beginning\n{{Beginning}}\n\n## Middle\n{{Middle}}\n\n## End\n{{End}}'),
  t('Books and writing', 'Book proposal', '# {{Title}}: {{Subtitle}}\n\n## Overview\n{{Overview}}\n\n## Readers\n{{Readers}}\n\n## Similar books and how this differs\n{{Comparable books}}\n\n## About the author\n{{Author}}\n\n## Marketing\n{{How you will reach readers}}'),
  t('Social and marketing', 'Social media month', '# {{Month}} content calendar\n\nAudience: {{Audience}}\nGoal: {{One goal}}\nPlatforms: {{Platforms}}\nPillars: {{Three pillars}}\n\n| Week | Teach | Show | Offer |\n|---|---|---|---|\n| 1 | {{Week 1 teach}} | {{Week 1 show}} | {{Week 1 offer}} |\n| 2 | {{Week 2 teach}} | {{Week 2 show}} | {{Week 2 offer}} |\n| 3 | {{Week 3 teach}} | {{Week 3 show}} | {{Week 3 offer}} |\n| 4 | {{Week 4 teach}} | {{Week 4 show}} | {{Week 4 offer}} |'),
  t('Social and marketing', 'Social post', '{{Hook}}\n\n{{Point}}\n\n{{Proof or example}}\n\n{{Call to action}}\n\n{{Hashtags}}'),
  t('Social and marketing', 'Campaign brief', '# {{Campaign name}}\n\nObjective: {{Objective}}\nAudience: {{Audience}}\nMessage: {{Message}}\nOffer: {{Offer}}\nChannels: {{Channels}}\nBudget: {{Budget}}\nRuns: {{Dates}}\nMeasure of success: {{Measure}}'),
  t('Social and marketing', 'Newsletter', 'Subject: {{Subject}}\n\nHi {{First name}},\n\n{{Opening}}\n\n## {{Main heading}}\n{{Main story}}\n\n{{One link or action}}\n\n{{Sign off}}'),
  t('Social and marketing', 'Customer story', '# {{Headline}}\n\nClient (with permission): {{Client or "a local business"}}\n\n## Problem\n{{Problem}}\n## What we did\n{{Work}}\n## Result, measured\n{{Result and source}}'),
  t('Sales', 'Proposal', '# Proposal for {{Client}}\n{{Date}}\n\n## What you told us\n{{Their need}}\n\n## What we will do\n{{Services}}\n\n## Timeline\n{{Timeline}}\n\n## Price\n{{Price and payment terms}}\n\n## Assumptions\n{{Assumptions}}\n\n## Next step\n{{Next step}}\n\n{{Your name}}'),
  t('Sales', 'Statement of work', '# Statement of work: {{Project}}\nBetween {{Your business}} and {{Client}}, {{Date}}\n\n## Scope\n{{Scope}}\n## Not included\n{{Exclusions}}\n## Deliverables and dates\n{{Deliverables}}\n## Client provides\n{{Client responsibilities}}\n## Fees\n{{Fees}}\n## Changes\nChanges to scope are agreed in writing before work starts.\n## Ending\n{{Notice period}}'),
  t('Sales', 'Discovery call notes', '# Discovery: {{Client}}, {{Date}}\n\nWhat prompted this: {{Trigger}}\nGoal in three months: {{Goal}}\nTried already: {{Tried}}\nWho decides: {{Decider}}\nBudget and timing: {{Budget and timing}}\nOpen questions: {{Open questions}}\nAgreed next step: {{Next step}}'),
  t('Sales', 'Call follow-up', 'Subject: Following our conversation\n\nHi {{First name}},\n\nThank you for your time. What I heard: {{Summary}}\n\nNext I will {{My action}} by {{Date}}. From you it would help to have {{Their action}}.\n\n{{Your name}}'),
  t('Clients', 'Onboarding checklist', '# Onboarding {{Client}}\n\n- [ ] Signed engagement letter\n- [ ] Records: {{Records needed}}\n- [ ] Access: {{Systems and logins to request}}\n- [ ] Contacts and how they prefer to hear from us: {{Contacts}}\n- [ ] Kickoff on {{Kickoff date}}\n- [ ] First deliverable: {{First deliverable}} by {{Due date}}'),
  t('Clients', 'Status update', 'Hi {{First name}},\n\nDone: {{Done}}\nIn progress: {{In progress}}\nWaiting on you: {{Needed from client}}\nNext date: {{Next date}}\n\n{{Your name}}'),
  t('Clients', 'Request for missing records', 'Hi {{First name}},\n\nTo finish {{Work}} for {{Period}} I still need:\n{{Missing items, one per line}}\n\nSending them by {{Date}} keeps us on schedule.\n\n{{Your name}}'),
  t('Clients', 'Meeting agenda', '# {{Meeting}}, {{Date}}\nPeople: {{People}}\nAim: {{Aim}}\n\n1. {{Item 1}}\n2. {{Item 2}}\n3. {{Item 3}}\n\nDecisions needed: {{Decisions}}'),
  t('Planning', 'One-page business plan', '# {{Business name}}\n\nProblem: {{Problem}}\nCustomer: {{Customer}}\nOffer: {{Offer}}\nPrice: {{Price}}\nHow customers find us: {{Channels}}\nCosts a month: {{Costs}}\nNumber that shows it works: {{Key measure}}\nNext 90 days: {{Plan}}'),
  t('Planning', 'Decision brief', '# Decision: {{Question}}\nBy: {{Date}}\n\n| | Option A | Option B |\n|---|---|---|\n| What | {{A}} | {{B}} |\n| Cost | {{A cost}} | {{B cost}} |\n| Risk | {{A risk}} | {{B risk}} |\n| Assumes | {{A assumes}} | {{B assumes}} |\n\nRecommendation: {{Recommendation}}\nWhat would change it: {{Trigger}}'),
  t('Planning', 'SWOT', '# SWOT: {{Subject}}\n\nStrengths: {{Strengths}}\nWeaknesses: {{Weaknesses}}\nOpportunities: {{Opportunities}}\nThreats: {{Threats}}\n\nSo we will: {{Actions}}'),
  t('Planning', 'Weekly plan', '# Week of {{Date}}\n\nThree outcomes: {{Outcomes}}\nClient promises due: {{Promises}}\nFollow-ups: {{Follow-ups}}\nAdmin: {{Admin}}\nNot this week: {{Parked}}'),
  t('Operations', 'Procedure (SOP)', '# {{Task}}\nOwner: {{Owner}}\nHow often: {{Frequency}}\n\n## Before you start\n{{Inputs needed}}\n## Steps\n{{Steps, one per line}}\n## Check\n{{How to know it is right}}\n## If something goes wrong\n{{What to do}}'),
  t('Operations', 'Month-end close', '# Close for {{Month}}\n\n- [ ] Bank and card accounts reconciled\n- [ ] Invoices sent and unpaid ones followed up\n- [ ] Receipts attached\n- [ ] Payroll and contractor payments recorded\n- [ ] Sales tax checked\n- [ ] Reports reviewed by {{Reviewer}}\n\nOpen items: {{Open items}}'),
  t('Operations', 'Job description', '# {{Role}}\n{{Employee or contractor}}, {{Hours}}, {{Place}}\n\n## What you will do\n{{Duties}}\n## What you bring\n{{Needs}}\n## Pay\n{{Pay}}\n## How to apply\n{{Apply}}'),
  t('Operations', 'Invoice note', 'Invoice {{Number}} to {{Client}}, {{Date}}\n\n{{Work done}}\n\nTotal due: {{Total}} by {{Due date}}\nHow to pay: {{Payment method}}\n\nThank you.'),
];

/** A template written with [Name] blanks (and none in braces) gets boxes for them. Links and checkboxes are left alone. */
export const asBoxes = (body: string): string => (body.includes('{{') ? body : body.replace(/\[([A-Za-z][^\]\n]{0,59})\](?!\()/g, (all, name: string) => (name.length < 2 ? all : `{{${name}}}`)));

/** The boxes a template asks for, once each, in the order they appear. */
export const boxesOf = (body: string): string[] => [...new Set([...body.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]))];

export const fill = (body: string, values: Record<string, string>): string => body.replace(/\{\{([^}]+)\}\}/g, (_, name: string) => values[name]?.trim() || `[${name}]`);
