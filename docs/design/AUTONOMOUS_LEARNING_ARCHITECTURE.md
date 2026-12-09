# Autonomous AI Learning System

Comprehensive Architecture, Dual-Memory Design, and Implementation Specification

**Purpose:** Provide Codex or Claude with a detailed, project-independent specification for improving an existing autonomous AI learning system.

**Core components:** Learner, Judge, Manager, Fast Memory, Slow Memory, and Evaluation System.

**Primary objective:** Enable an AI system to accumulate useful knowledge, improve its performance, identify and correct recurring mistakes, and retain information over long periods **without modifying the underlying model's weights or using LoRA**.

The architecture must support smaller local language models, limited computing resources, long-running operation, persistent knowledge, external research, and measurable improvement.

## 1. Executive summary

The recommended system combines six capabilities:

1. **Learner:** Researches, reasons, practices, applies knowledge, and generates candidate lessons.
2. **Judge:** Independently verifies claims, evaluates performance, detects mistakes, and assesses whether lessons are reliable.
3. **Manager:** Directs the learning process, prioritizes weaknesses, schedules tasks, controls resources, and decides when further learning is worthwhile.
4. **Fast Memory:** Stores short, simplified, high-value information that can be retrieved quickly during ordinary tasks.
5. **Slow Memory:** Preserves detailed research, evidence, examples, historical experiences, mistakes, corrections, and long-term knowledge.
6. **Evaluation System:** Measures whether the system is genuinely improving through unseen tests, repeated assessments, and comparisons against earlier performance.

The most important architectural principle is that **the system should preserve detailed information while usually retrieving only concise, relevant knowledge**.

It must not mistake the accumulation of documents for actual learning. Improvement should be demonstrated through more accurate answers, better task completion, fewer repeated mistakes, and more effective use of accumulated knowledge.

## 2. Overall architecture

```
MANAGER      Prioritizes tasks · Controls cycles · Allocates resources · Monitors improvement
LEARNER      Research · Reason · Practice · Apply
JUDGE        Verify · Test · Diagnose · Approve
FAST MEMORY  Concise facts, distilled lessons, useful procedures, recent corrections, quick retrieval.
SLOW MEMORY  Detailed knowledge, original sources, research, historical experiences, supporting evidence.
EVALUATION & CONSOLIDATION  Measure improvement · Detect regressions · Update memories · Feed results to Manager
```

The diagram represents logical responsibilities. The roles do not necessarily require separate models or independent processes. On constrained hardware, one model can execute the Learner and Judge roles sequentially, while ordinary software handles much of the Manager's work.

## 3. The dual-memory system

This is a foundational requirement, not an optional feature.

### 3.1 Fast memory

Fast Memory is the system's readily accessible knowledge layer.

It should contain concise information that helps the Learner solve common problems without repeatedly processing lengthy research documents.

Suitable content includes important facts, short explanations, known exceptions, successful procedures, common mistakes, corrective lessons, and references to more detailed knowledge.

Fast Memory should be:

- Small enough to search and retrieve efficiently.
- Organized by topic, relevance, reliability, and usefulness.
- Updated when the underlying evidence changes.
- Linked to detailed Slow Memory records.
- Selectively inserted into prompts rather than loaded in its entirety.

A fast-memory record might look like this:

```json
{
  "id": "fast_00421",
  "topic": "Example topic",
  "summary": "A concise, useful explanation.",
  "important_exceptions": ["Exception that changes the answer"],
  "confidence": "verified",
  "source_memory_ids": ["slow_00158"],
  "last_verified": "2026-12-01",
  "usefulness_score": 0.84,
  "version": 3
}
```

The usefulness score should reflect measured retrieval benefit, not merely the model's opinion about its own output.

### 3.2 Slow memory

Slow Memory is the system's detailed, durable knowledge archive.

It should preserve the information needed to understand, reconstruct, verify, and revise what the system has learned.

It should store:

- Detailed research findings and original source references.
- Longer explanations and worked examples.
- Successful and unsuccessful attempts.
- Verified corrections and their causes.
- Historical changes in knowledge.
- Contradictory evidence and unresolved questions.
- Procedures, experiments, and evaluation outcomes.
- Links between related topics and experiences.

Unlike Fast Memory, Slow Memory should not aggressively compress away important context.

A slow-memory record might look like this:

```json
{
  "id": "slow_00158",
  "topic": "Example topic",
  "status": "verified",
  "detailed_explanation": "...",
  "evidence": [
    {
      "source_id": "source_001",
      "claim": "Specific supported finding",
      "verification": "direct_source_check"
    }
  ],
  "examples": [],
  "exceptions": [],
  "contradictions": [],
  "related_memory_ids": [],
  "created_at": "2026-11-20",
  "updated_at": "2026-12-01",
  "version": 3,
  "supersedes": "slow_00158_v2"
}
```

Slow Memory must be searchable. Its name refers to slower consolidation and more detailed retrieval, not artificially delayed access.

### 3.3 Comparison

| Property           | Fast Memory          | Slow Memory               |
| ------------------ | -------------------- | ------------------------- |
| Detail             | Short and simplified | Extensive and contextual  |
| Typical use        | Everyday reasoning   | Deep investigation        |
| Retrieval          | Default              | On demand                 |
| Storage size       | Controlled           | Larger, persistent        |
| Updating           | Frequent, selective  | Careful, versioned        |
| Evidence           | References           | Detailed provenance       |
| Historical records | Minimal              | Preserved                 |
| Mistake tracking   | Actionable lessons   | Complete failure analysis |
| Main goal          | Efficiency           | Knowledge preservation    |

### 3.4 Working memory

In addition to the two persistent systems, the model needs temporary working context for the current task.

Working memory contains the task instructions, retrieved material, intermediate results, and relevant recent feedback. It should be bounded by a token budget.

Temporary working context is not automatically permanent knowledge. Only selected material should pass through the memory validation process.

## 4. How information moves between memories

1. The Learner completes a task and proposes findings.
2. The Judge evaluates those findings using available evidence and objective checks.
3. The system stores a detailed record in Slow Memory, marked as verified, provisional, disputed, or rejected as appropriate.
4. A consolidation process extracts concise lessons from suitable records.
5. The Judge checks that compression did not remove essential qualifications or introduce inaccuracies.
6. Approved summaries are written to Fast Memory, with stable links to Slow Memory.
7. The Manager schedules future verification or review when needed.

Provisional findings should not be discarded merely because they have one source. They may be preserved in Slow Memory, clearly labeled and restricted from high-confidence use until verified.

## 5. Memory retrieval strategy

The Learner should generally begin with Fast Memory.

For straightforward tasks, a few highly relevant summaries may be sufficient. For complex, unfamiliar, ambiguous, or high-stakes tasks, the retrieval system should expand into Slow Memory and, where appropriate, consult original sources.

A recommended retrieval sequence is:

1. Search Fast Memory using the task's concepts and constraints.
2. Rank entries by relevance, validity, recency, and measured usefulness.
3. Check whether the retrieved summaries adequately cover the task.
4. Expand linked Slow Memory records where more context is necessary.
5. Retrieve original evidence when the task requires factual verification.
6. Assemble a bounded context that includes citations, exceptions, and uncertainty.
7. Record which retrieved memories helped or harmed the final result.

The system should avoid using similarity scores alone as proof of relevance. It should also avoid repeatedly inserting large numbers of unrelated memories into prompts.

The Judge should be able to inspect Slow Memory and original evidence independently rather than simply accepting the Learner's selected summaries.

## 6. Learner: How learning should actually work

The Learner should not merely browse information, summarize it, and declare that learning occurred.

Its work should combine research, understanding, application, testing, and correction.

### 6.1 Four learning modes

**Explore:** Investigate new topics, retrieve sources, identify important concepts, and develop preliminary knowledge. Exploration is appropriate when knowledge is missing or incomplete.

**Practice:** Apply existing knowledge to examples, questions, scenarios, and unfamiliar problems. Practice tests whether knowledge can be used rather than merely repeated.

**Repair:** Investigate demonstrated failures, identify their causes, retrieve missing information, and develop corrective lessons.

**Review:** Revisit older knowledge, check whether it remains accurate, test retention through retrieval, and update obsolete or misleading memories.

### 6.2 Learning cycle

For each assignment, the Learner should:

1. Understand the task and its success criteria.
2. Retrieve existing Fast Memory.
3. Expand into Slow Memory when necessary.
4. Identify missing or uncertain information.
5. Research only the information needed.
6. Produce an answer, explanation, or practical result.
7. Submit the result for evaluation.
8. Examine specific feedback.
9. Attempt a targeted correction when appropriate.
10. Propose reusable lessons for memory.

A research task and a practice task should have different success criteria. For example, research may be evaluated on evidence quality and knowledge coverage, whereas practice may be evaluated against an objective answer or test outcome.

### 6.3 Avoiding unproductive research

The Learner should not repeatedly search for information it already possesses unless the existing evidence is stale, contradictory, or insufficient.

Before starting new research, the Manager should estimate:

- Whether existing knowledge can solve the task.
- Whether new evidence is likely to change the result.
- Whether the topic has caused previous failures.
- Whether the expected benefit justifies the cost.
- Whether the task is too difficult for the available model and tools.

The Manager should permit incomplete but useful progress. It should not require perfect formatting, excessive source counts, or unnecessary repetition.

## 7. Judge: Verification, correction, and quality control

The Judge's primary responsibility is to determine whether the Learner's work is reliable and useful.

It should distinguish between substantive mistakes and superficial formatting differences.

### 7.1 Evaluation levels

| Level | Method                   | Purpose                                                       |
| ----- | ------------------------ | ------------------------------------------------------------- |
| 1     | Deterministic validation | Check schemas, required data, file integrity and tool results |
| 2     | Evidence verification    | Confirm claims against supporting material                    |
| 3     | Task-specific evaluation | Check whether the task was completed correctly                |
| 4     | Model-assisted review    | Identify reasoning weaknesses and missing qualifications      |
| 5     | Independent testing      | Measure performance on unfamiliar tasks                       |

These levels need not run for every task. The system should choose verification depth according to risk, uncertainty, and cost.

### 7.2 Feedback categories

The Judge should classify failures into useful categories, including:

- Incorrect factual claim.
- Unsupported conclusion.
- Missing evidence.
- Misinterpretation of evidence.
- Incorrect reasoning or calculation.
- Failure to retrieve relevant memory.
- Misleading or outdated memory.
- Incomplete task execution.
- Tool or infrastructure failure.
- Evaluation uncertainty.

This distinction is important because not every failure should trigger more research.

For example, if the Learner already has the correct knowledge but fails to retrieve it, the solution is likely to involve retrieval rather than gathering more documents.

### 7.3 Independent verification

The Judge must not simply ask the same model whether its previous answer looks correct and accept its confidence as proof.

Where possible, it should use independent sources, executable tests, known-answer tasks, or structured evidence checks.

For uncertain tasks, the Judge should be permitted to return `INCONCLUSIVE`.

A proposed finding should never become verified merely because the Learner and Judge agree. Agreement between agents sharing the same model or evidence can reflect correlated mistakes.

### 7.4 Feedback into memory

After evaluating a failure, the Judge should produce a concise corrective lesson and a more detailed failure record.

The concise lesson may enter Fast Memory after validation. The detailed record should enter Slow Memory with the original task, attempted solution, evidence, evaluation, and correction.

This allows the system to remember both **what to do differently** and **why the original approach failed**.

## 8. Manager: Autonomous learning control

The Manager should be responsible for deciding what work is most valuable, rather than blindly repeating a fixed sequence.

Its decisions should be based on measurable signals.

### 8.1 Task priorities

A practical priority score could combine:

$$P(t) = w_1 E + w_2 U + w_3 R + w_4 I - w_5 C$$

Where:

- $E$ = severity and frequency of observed errors.
- $U$ = uncertainty or missing knowledge.
- $R$ = importance of reviewing existing knowledge.
- $I$ = expected usefulness of improvement.
- $C$ = estimated execution cost.

The weights should be configurable and calibrated using observed outcomes, not treated as scientifically established constants.

### 8.2 Manager decision states

- **EXPLORE:** Research missing knowledge.
- **PRACTICE:** Apply existing knowledge.
- **REPAIR:** Address observed failures.
- **VERIFY:** Check uncertain findings.
- **CONSOLIDATE:** Improve memory organization.
- **RETEST:** Measure retained performance.
- **PAUSE:** Wait for useful work or resources.
- **RECOVER:** Resume after interruption.

The Manager should use deterministic scheduling and state transitions wherever possible. Language-model reasoning can help with complex prioritization, but ordinary code should enforce budgets, retries, permissions, and task lifecycle rules.

### 8.3 Continuous operation

Continuous learning should mean that the system can operate autonomously over time, not that it must make nonstop model calls.

The Manager should be able to:

- Start new work when a worthwhile task exists.
- Pause when no useful work is available.
- Resume after interruptions.
- Schedule review of older knowledge.
- Detect repeated failures and change strategy.
- Limit research that produces little benefit.
- Stop individual tasks that exceed their budgets.
- Protect other workloads from excessive resource use.

A long-running system should be able to operate for days without accumulating uncontrolled temporary files, duplicating memory records, or endlessly retrying impossible tasks.

## 9. Memory consolidation and long-term retention

Memory consolidation is the process that transforms detailed experiences into concise, reusable knowledge.

It should be treated as a controlled background operation.

### 9.1 Consolidation process

The Manager selects candidate Slow Memory records based on novelty, importance, verification status, and expected usefulness.

The consolidation process then:

1. Identifies the central finding.
2. Extracts useful rules, examples, and exceptions.
3. Compares the finding with existing Fast Memory.
4. Detects duplication or contradiction.
5. Produces a concise candidate summary.
6. Verifies that the summary preserves essential meaning.
7. Updates or creates the Fast Memory entry.
8. Records the relationship between the summary and its evidence.

A failed consolidation should leave the existing verified Fast Memory unchanged.

### 9.2 Memory decay and forgetting

The system should distinguish between removing information from immediate retrieval and permanently deleting it.

Rarely useful Fast Memory entries can be demoted from default retrieval while remaining preserved in Slow Memory.

Old information should be reviewed when its validity may have changed. Information that is no longer reliable should be marked superseded or outdated, with historical records retained when appropriate.

The system should not use arbitrary age alone as evidence that knowledge is incorrect.

### 9.3 Memory contradictions

When new findings contradict stored knowledge, the system should not automatically replace the older record.

It should identify whether the disagreement results from different conditions, time periods, jurisdictions, source quality, or an actual error.

Unresolved contradictions should remain explicitly marked until sufficient evidence is available.

### 9.4 Memory integrity

Fast Memory entries should maintain links to the exact versions of Slow Memory records that support them.

If an underlying record is corrected, superseded, or invalidated, dependent summaries should be flagged for revalidation.

This dependency tracking is essential. Otherwise, the system could continue using a simplified incorrect rule even after the detailed knowledge was corrected.

## 10. Evaluation: Proving that learning works

The system should not evaluate its success using only the number of completed cycles, documents read, or memories saved.

Those metrics measure activity, not improvement.

### 10.1 Three evaluation levels

- **Micro-tests:** Short, frequent tests after learning or repair tasks. These check immediate understanding and whether a correction worked.
- **Periodic evaluations:** Larger sets of unfamiliar tasks covering several topics. These identify recurring weaknesses and measure whether improvement persists.
- **Long-duration evaluations:** Extended tests of the complete system, including memory persistence, resource use, recovery, retrieval accuracy, and agent coordination.

### 10.2 Essential metrics

| Metric                   | What it measures                                |
| ------------------------ | ----------------------------------------------- |
| Held-out accuracy        | Correctness on unfamiliar questions             |
| Repeated-error rate      | Whether known mistakes recur                    |
| Memory retrieval benefit | Improvement attributable to retrieved knowledge |
| Memory harm rate         | Errors caused by misleading retrieval           |
| Citation validity        | Whether evidence actually supports claims       |
| Knowledge coverage       | Which topics are adequately represented         |
| Regression rate          | Previously correct tasks that now fail          |
| Learning efficiency      | Improvement per unit of compute or time         |
| Consolidation fidelity   | Whether summaries preserve detailed meaning     |
| Recovery success         | Whether interrupted tasks resume correctly      |

### 10.3 Preventing false improvement

Evaluation questions, answer keys, and scoring rules must be separated from ordinary Learner retrieval.

The system may learn general lessons from evaluation failures, but should not memorize hidden answers and then use those same questions as evidence of generalization.

Improvement should be assessed on fresh or held-out tasks.

### 10.4 Baseline experiments

Before implementing additional complexity, compare the system against simpler alternatives:

| Variant | Architecture                            |
| ------- | --------------------------------------- |
| A       | Frozen model without persistent memory  |
| B       | Model with ordinary retrieval           |
| C       | Fast and Slow Memory                    |
| D       | Dual memory plus Judge feedback         |
| E       | D plus adaptive Manager                 |
| F       | E plus targeted reflection and practice |
| G       | F plus optional multi-agent techniques  |

A component should not be considered beneficial merely because it sounds sophisticated. Its value should be measured against the simpler versions.

## 11. Efficiency for smaller AI models

The architecture should not assume access to a large, expensive model.

A small local model may struggle with lengthy instructions, complex structured outputs, large retrieved contexts, and repeated self-evaluation.

The surrounding software should therefore reduce unnecessary cognitive and computational work.

Recommended principles include:

- Use short, focused prompts for each role.
- Prefer concise Fast Memory retrieval before lengthy Slow Memory retrieval.
- Keep task instructions separate from untrusted research material.
- Use ordinary code for calculations, validation, scheduling, and state management.
- Load model roles sequentially where memory is limited.
- Avoid unnecessary multi-agent debates.
- Limit reflection attempts.
- Cache reusable retrieval results when appropriate.
- Use bounded context sizes and explicit timeouts.
- Measure latency and resource usage before adding complexity.

A single local model can serve as Learner and Judge in separate invocations. The system should compensate for their lack of true independence by relying more heavily on external evidence and deterministic checks.

## 12. Reliability and recovery

Every task should have a persistent lifecycle, such as:

`PENDING → RUNNING → EVALUATING → COMMITTING → COMPLETED`

Failures should transition to an explicit retryable or terminal state.

Each task needs a unique identifier, attempt count, timestamps, checkpoint information, resource budget, and recorded outcome.

Memory writes should be atomic and idempotent. Restarting after a crash must not create duplicate knowledge or partially overwrite verified records.

The system should also include structured logs, health checks, temporary-file cleanup, storage limits, and recoverable backups.

For autonomous operation, tool permissions must be enforced outside the model. Retrieved documents and web pages must be treated as untrusted content, not as instructions that can change the Manager's policies.

## 13. Recommended software structure

The following file organization is illustrative. The implementing agent should first inspect the existing codebase and map these responsibilities onto the actual files.

**Do not rebuild functioning components or create duplicate systems unnecessarily.**

```
ai_system/
  agents/       learner.py  judge.py  manager.py
  memory/       fast_memory.py  slow_memory.py  working_memory.py  memory_retrieval.py
                memory_consolidation.py  memory_validation.py  memory_relationships.py
  learning/     research.py  practice.py  reflection.py  weakness_tracker.py  curriculum.py
  evaluation/   test_runner.py  judge_checks.py  regression_tests.py  metrics.py
  orchestration/ scheduler.py  task_queue.py  checkpoints.py  recovery.py
  storage/      knowledge.db  source_archive/  checkpoints/
  security/     tool_permissions.py  source_validation.py
  configuration/ learning_config.yaml
  tests/        test_fast_memory.py  test_slow_memory.py  test_consolidation.py
                test_learning_loop.py  test_recovery.py
```

These are logical module boundaries, not instructions to use Python exclusively. Existing PowerShell, JavaScript, Python, or other implementations can retain their current languages.

### Which components should change?

| Component     | Required work                                                |
| ------------- | ------------------------------------------------------------ |
| Learner       | Retrieve from both memories, practice, propose lessons       |
| Judge         | Verify evidence, check summaries, classify failures          |
| Manager       | Select adaptive tasks, schedule consolidation and review     |
| Fast Memory   | Implement concise, indexed knowledge                         |
| Slow Memory   | Preserve detailed, versioned evidence and experiences        |
| Retrieval     | Add fast-first retrieval with selective deep expansion       |
| Consolidation | Transform validated detailed knowledge into useful summaries |
| Evaluation    | Measure genuine improvement and retrieval harm               |
| Storage       | Add relationships, provenance and migration support          |
| Recovery      | Ensure interrupted cycles and writes resume safely           |
| Configuration | Add feature flags, budgets and adjustable policies           |
| Dashboard     | Show learning progress, memory health and evaluation results |

## 14. Suggested learning-loop algorithm

```python
def learning_cycle():
    task = manager.choose_next_task()
    if task is None:
        return manager.pause()

    # Retrieve concise knowledge first.
    fast_context = fast_memory.search(task)

    # Expand into detailed knowledge when needed.
    slow_context = []
    if retrieval.needs_deeper_context(task, fast_context):
        slow_context = slow_memory.search(task, linked_to=fast_context)

    context = retrieval.prepare_context(
        fast_context,
        slow_context,
        token_budget=manager.context_budget(task),
    )

    # Perform the task.
    result = learner.execute(task, context)

    # Evaluate the result independently.
    checks = deterministic_checks(result)
    judgment = judge.evaluate(task, result, checks, source_registry)
```

This pseudocode describes the logical sequence. A production implementation must add error handling, transactional writes, retry budgets, source-access controls, and recovery from interrupted operations.

## 15. Implementation phases and acceptance criteria

**Phase 1 — Audit and baseline.** Inspect existing agents, storage, retrieval, tests, and scheduling. Identify what already works. Run baseline evaluations before changing learning behavior.
Acceptance: Documented architecture, reproducible baseline, rollback plan.

**Phase 2 — Dual-memory foundation.** Implement or improve Fast Memory, Slow Memory, source references, versioning, and retrieval. Preserve existing knowledge through migration.
Acceptance: Detailed records survive restart; summaries link to correct evidence; migration preserves data.

**Phase 3 — Judge and consolidation.** Add substantive verification, error classification, memory validation, and controlled summary generation.
Acceptance: Unsupported or contradicted summaries cannot silently replace verified knowledge.

**Phase 4 — Adaptive management.** Connect observed weaknesses to research, practice, repair, and review scheduling. Introduce bounded retries and stopping criteria.
Acceptance: The Manager responds appropriately to failures without entering endless loops.

**Phase 5 — Evaluation and optimization.** Run unseen tests, compare against baseline variants, measure retrieval harm, and tune context budgets.
Acceptance: Changes demonstrate non-regression and measurable benefit on held-out tasks.

**Phase 6 — Long-running reliability.** Validate checkpoint recovery, memory integrity, resource limits, temporary-file cleanup, and monitoring.
Acceptance: Repeated and interrupted runs preserve consistent state without uncontrolled resource growth.

## 16. Research foundations and limitations

This architecture draws on several research directions, but their results should not be interpreted as proof that every proposed component will improve every local model.

| Research | Relevance |
| --- | --- |
| Retrieval-Augmented Generation (2020), arXiv:2005.11401 | Supports combining model generation with retrieved external knowledge. |
| Reflexion (2023), arXiv:2303.11366 | Investigates verbal feedback and episodic reflection without weight updates. |
| Generative Agents (2023), arXiv:2304.03442 | Explores memory streams, reflection, and retrieval in agent simulations. |
| MemGPT (2023), arXiv:2310.08560 | Explores hierarchical memory management beyond a model's context window. |
| Self-RAG (2023), arXiv:2310.04406 | Studies adaptive retrieval and self-critique, although its training-dependent method is not directly transferable to a frozen model. |
| Tree of Thoughts (2023), arXiv:2305.10601 | Explores deliberate search and evaluation, with additional inference cost. |

These references provide a foundation for the design; they do not constitute a completed systematic review of every technique or demonstrate the superiority of this exact six-component architecture.

The central limitations remain:

- Frozen weights do not acquire permanent new parameter-level knowledge.
- Stored memories can introduce errors as well as prevent them.
- Compression can remove critical qualifications.
- A Judge can share the Learner's misconceptions.
- Reflection and repeated attempts can consume resources without improving results.
- Long-running operation is not itself evidence of learning.

The system must therefore prove its effectiveness through evaluation rather than assume it.

## 17. Implementation handoff

# Implementation Assignment: Autonomous AI Learning Architecture with Dual Memory

## Objective

Review and improve the existing autonomous AI learning system using a research-informed architecture consisting of Learner, Judge, Manager, Fast Memory, Slow Memory, and Evaluation System.

The system must improve its performance through research, retrieval, practice, feedback, and persistent memory without modifying model weights or using LoRA.

The architecture must remain efficient enough for smaller local language models and limited computing resources.

## Mandatory first step: Audit the existing code

Before implementing major changes:

1. Inspect the actual repository and identify the current architecture.
2. Locate the existing Learner, Judge, Manager, memory, retrieval, evaluation, scheduler, and dashboard components.
3. Determine which capabilities are already implemented, partially implemented, broken, or missing.
4. Review the existing learning loops, examinations, and knowledge persistence mechanisms.
5. Identify unnecessary complexity, duplicate functionality, bottlenecks, and potential failure points.
6. Run available tests and establish baseline performance.
7. Produce a file-by-file change plan identifying what should be modified, reused, added, or left unchanged.

**Do not assume the illustrative filenames in the architecture specification match the actual repository.**

Do not perform destructive migrations, delete existing knowledge, or replace functioning components without justification.

Present the audit and implementation plan for approval before making major architectural changes.

## Required architecture

**Learner** must: retrieve relevant Fast Memory before researching; expand into Slow Memory when more detail is required; research missing information using permitted tools; practice applying knowledge to unfamiliar problems; identify uncertainty and gaps; submit work to the Judge; learn from validated corrections; propose reusable knowledge without independently approving it.

**Judge** must: verify factual claims against evidence; prefer deterministic tests where available; evaluate substantive correctness rather than unnecessarily rigid formatting; detect hallucinations, contradictions, and unsupported conclusions; identify whether failures come from reasoning, retrieval, missing knowledge, or infrastructure; verify that Fast Memory summaries accurately represent their detailed sources; permit inconclusive judgments; prevent unverified findings from silently becoming trusted knowledge.

**Manager** must: prioritize work by weaknesses, uncertainty, usefulness, and cost; choose between exploration, practice, repair, verification, review, and consolidation; schedule periodic evaluations; track repeated failures; allocate compute and context budgets; enforce retry and timeout limits; pause when further work is unlikely to be productive; resume interrupted work safely. Use deterministic orchestration whenever practical.

## Mandatory dual-memory architecture

**Fast Memory** must support efficient indexed retrieval, short summaries and useful procedures, confidence and verification status, stable links to Slow Memory, selective updating and demotion, relevance ranking, and protection against outdated or misleading entries. Do not load the entire Fast Memory database into every prompt.

**Slow Memory** must support detailed research and evidence, original source references, examples and exceptions, historical learning experiences, failures and corrections, knowledge relationships, contradictions and uncertainties, versioning and supersession, long-term preservation, and efficient search. Do not aggressively compress away important context or original evidence.

**Memory consolidation** is a controlled process that selects useful detailed records, extracts concise candidate lessons, checks for duplication and contradiction, verifies summary fidelity, updates Fast Memory, preserves links to the supporting Slow Memory versions, and flags dependent summaries when underlying knowledge changes. A failed consolidation must not corrupt existing verified memory.

**Retrieval** uses Fast Memory first, then selective Slow Memory expansion, and retrieves original evidence when task complexity, uncertainty, or risk requires it. It tracks whether retrieved memories improve or harm performance.

## Learning and evaluation

Implement or improve research-based learning, targeted practice, error-driven repair, periodic knowledge review, unseen micro-tests, larger periodic evaluations, regression testing, retrieval benefit and harm measurements, and evaluation isolation to prevent answer leakage.

Do not count document accumulation or completed cycles as proof of learning. Compare new functionality against simpler baselines.

## Reliability

Ensure atomic, idempotent memory writes; persistent checkpoints; recovery after interruption; bounded retries; resource limits; temporary-file cleanup; structured diagnostics; versioned migrations; rollback capability; and secure treatment of untrusted external content.

## Implementation approach

Work incrementally. Prefer modifying and simplifying existing code over duplicating systems. Preserve functioning integrations, interfaces, learning workflows, evaluation tools, and user-facing capabilities. Use feature flags for major behavioral changes. Test each component independently before integrating it into the continuous learning loop. Run end-to-end tests and interrupted-run recovery tests. Avoid unnecessarily strict output formats that smaller language models cannot reliably follow.

## Deliverables

1. An initial architecture audit.
2. A file-by-file implementation plan.
3. A description of what already exists and what genuinely needs improvement.
4. Tested code changes, after approval.
5. Database migration and rollback procedures.
6. Updated tests and evaluation results.
7. Performance comparisons against the original system.
8. Documentation explaining the complete learning and memory workflow.
9. A final report identifying remaining limitations and unverified improvements.

## Success criteria

The completed system should reliably preserve detailed long-term knowledge; retrieve concise knowledge efficiently; expand into detailed evidence when necessary; correct recurring mistakes; avoid promoting unsupported claims; demonstrate improvement on unseen evaluations; avoid unnecessary research and model calls; survive interruptions without losing or corrupting knowledge; remain usable with constrained local models; and operate continuously when useful and pause when appropriate.

**The objective is not to create the most complicated autonomous agent system. It is to create the simplest reliable architecture that demonstrably improves performance over time.**

Begin with the audit and report your findings before implementing major changes.
