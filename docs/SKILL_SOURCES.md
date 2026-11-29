# Where the new skills come from

The skills in `src/skills/craftSkills.ts` are written for Atlas in its own words. They are short (a phone model has room for about 1,500 characters of skill text), they run no scripts, and they use Atlas's own tools. No text was copied from the packs below. Each pack was read for the subject it covers; the licences were checked on 2026-11-29.

| Pack | Licence | What Atlas took from it | Atlas skills |
|---|---|---|---|
| nextlevelbuilder/ui-ux-pro-max-skill | MIT | The subject: choosing a style, design tokens, critique | website-single-page, ui-style-picker, design-tokens-spec, ui-critique-hierarchy, deck-outline-brief |
| ciembor/agent-rules-books | MIT | The subjects of 14 programming books (the repo says its rules do not reproduce book text) | clean-code-review, small-step-refactor, legacy-safe-change, deep-module-review, ubiquitous-language, failure-modes-review, data-system-tradeoffs, boundary-review |
| microsoft/markitdown | MIT | Not a skill pack. It is a Python converter, which a phone cannot run | convert-to-markdown, table-to-markdown (Atlas reads PDF, Word and sheets itself) |
| borghei/Claude-Skills | MIT plus Commons Clause (no selling the software) | The subjects only: bug diagnosis, PR descriptions, specs, accessibility, page building. Nothing copied, because of the Commons Clause | bug-root-cause, pr-description-writer, spec-first-plan, accessibility-page-check |
| Light0305/Light-Science | MIT (third-party parts keep their own licences) | The research workflow: search, question, design, analysis, writing, review | literature-search-plan, research-question-sharpener, experiment-design-plan, results-analysis-check, paper-section-writer, figure-table-brief, prereview-checklist, journal-fit-check |
| Bhanunamikaze/Agentic-SEO-Skill | MIT | The SEO subjects: audit, schema, answer engines | seo-page-audit, keyword-topic-plan, meta-tags-writer, schema-jsonld-writer, answer-ready-content, content-brief-seo |
| social-media-skills/skills | MIT | The social formats: hooks, posts, calendars, video scripts | social-post-pack, hook-first-line, content-calendar-month, short-video-script, brand-voice-profile |
| coreyhaines31/marketingskills | MIT | The marketing subjects: copy, email, ads, launches, conversion | landing-copy-sections, cro-page-review, positioning-statement, cold-email-draft, email-sequence-plan, ad-copy-variants, launch-plan-marketing, competitor-compare-page |
| rohitg00/agentmemory | Apache-2.0 | Not a skill pack. It is a memory server for coding agents. Atlas has its own knowledge graph | memory-capture, memory-recall (use `graph_add` and `graph_query`) |
| VoltAgent/awesome-agent-skills | MIT | Not a skill pack. It is a list of links to other repos | none |

## Adding an upstream skill as it is

The Skills screen can add a `SKILL.md`, a folder or a zip (Settings, Skills, Add your own skill). For the MIT packs this is allowed if you keep the licence file with it. Two limits to know:

- A long skill is cut to fit the phone model's memory (the tail is left out), so results with small models are weaker than with the short versions.
- Skills that need Python or other programs (several in these packs) only have their instructions followed on a phone. Their scripts are kept and can run in the Windows app, after showing you the script and asking each time.
- Do not add skills you do not trust: their text steers the AI.
