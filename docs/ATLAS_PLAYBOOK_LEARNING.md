# How Atlas learns without changing the model

Atlas teaches a model a subject without training it: no weight changes and no LoRA. Everything it learns is plain text and data in
the on-device knowledge database, so any model (small or large, llama.cpp or LiteRT, today's or next year's) reads the same lessons
and facts. Swapping the learner, judge or manager model keeps everything learned.

## The three stores

1. **Claims with evidence** (retrieval, already in Atlas). Facts with the passage they came from, reviewed before they count.
   The learner sees only the claims that bear on the question, inside a token budget (`workingContext.ts`).
2. **The playbook** (`playbook.ts`, table `atlas_playbook`). Short lessons on how to work: steps to follow, formulas, rules that
   worked, mistakes to avoid and worked examples. Each lesson has a helpful count and a harmful count.
3. **Experience** (`memoryLedger.ts`). What was tried and how it went, so repeated failures show up for the manager.

## How the playbook works

- **Learner (generator).** Before each report it is shown the lessons that fit the question, best scored first, within about 12%
  of the prompt budget, and at most one worked example. The prompt says lessons are not sources and the sources win.
- **Judge (reflector).** Its verdict scores the lessons the report used: a pass adds one to each lesson's helpful count; a fail adds
  one to the harmful count of only the lessons its reason is about. A fail's reason is kept as a mistake to avoid. The judge's
  `LESSON:` lines become lessons.
- **Manager (curator).** It now adds only new or corrected lessons (0 to 4) instead of rewriting the whole list. Code, not the
  model, merges a lesson that repeats an old one (counted as agreement), retires a lesson whose score falls to zero (kept for
  history, never deleted) and caps the playbook at 150 lessons per subject.
- **Exams.** In memory mode the exam answerer also reads the playbook (without changing its scores), so the exam shows whether
  the kept lessons help compared with sources alone.

Score = 2 + helpful - harmful. A lesson starts at 2 and is retired at 0.

## Taken from the earlier advisory app

Three rules the earlier advisory app's learning had and Atlas lacked are now in Atlas:

- **Code owns the arithmetic.** Every sum a report states is recomputed in code (`arithmeticSignals` in `evidenceGate.ts`). A
  wrong one fails the facts gate, however the judge scored the report.
- **Real-world outcomes.** An open report asks whether it worked when the person used it. The answer credits the lessons the
  report was written with and is kept as experience (`reportOutcome.ts`). Like the app's feedback ledger, it never verifies a fact.
- **Two approvals for a new question.** A question the manager adds goes through the same checks and a judge ruling before it is
  studied (`judgeAddedQuestions` in `engineLearner.ts`).

## Why this method

| Paper | What Atlas takes from it |
|---|---|
| Zhang et al., *Agentic Context Engineering* (ACE), ICLR 2026, [arXiv:2510.04618](https://arxiv.org/abs/2510.04618) | Generator, reflector and curator roles; a playbook of itemized lessons with helpful and harmful counts; small delta updates merged by code, because rewriting the whole context each time loses detail ("context collapse"). Reported +10.6% on agent tasks and +8.6% on finance tasks with no weight changes. |
| Zhao et al., *ExpeL: LLM Agents Are Experiential Learners*, AAAI 2024, [arXiv:2308.10144](https://arxiv.org/abs/2308.10144) | Insights with an importance count that starts at 2, goes up on agreement and down on disagreement, and is removed at 0; successful examples retrieved by similarity as few-shot examples. |
| Shinn et al., *Reflexion*, NeurIPS 2023, [arXiv:2303.11366](https://arxiv.org/abs/2303.11366) | A short written reflection on a failure, kept and shown on later attempts. |
| Suzgun et al., *Dynamic Cheatsheet*, EACL 2026, [arXiv:2504.07952](https://arxiv.org/abs/2504.07952) | A growing memory of strategies and snippets reused at test time by black-box models, with no access to weights. |
| Liu et al., *What Makes Good In-Context Examples for GPT-3?*, 2022, [arXiv:2101.06804](https://arxiv.org/abs/2101.06804) | Choose the examples closest to the question rather than fixed ones. |

The known weakness (ACE says so too) is that a noisy judge can teach wrong lessons. Atlas limits that: a failure blames only the
lessons its reason names, lessons never count as sources or facts, claims still need a review to be verified, and every lesson
records which model wrote it.

## Moving it

The playbook travels in the `atlas-knowledge-jsonl` export as `playbook` records, with its counts and author model. Importing the
same file twice changes nothing.
