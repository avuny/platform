# Technical Writing Standard

## 1. Purpose

This standard defines how technical information must be written across the repository so that it is clear to both human engineers and AI agents.

The goal is not to remove technical depth or make every document informal. The goal is to communicate complex engineering ideas with precision, explicit reasoning, and language that an international software engineer can follow without having to decode the author's shorthand.

A document is not successful merely because an AI agent can infer what the author intended. It must communicate the same intent clearly to a human reader.

## 2. Scope

Apply this standard when creating or materially revising:

- Architecture documents, technical specifications, design proposals, and decision records.
- Development plans, implementation plans, and module documentation.
- GitHub Issues, Pull Request descriptions, review comments, and release notes.
- Agent instructions, task prompts, handoffs, and generated reports.
- Runbooks, troubleshooting guides, onboarding documentation, and operational procedures.
- Any other technical communication that a human engineer or AI agent is expected to use.

This standard does not require rewriting every existing document immediately. Apply it to new work and to existing material whenever that material is materially revised. Follow any more specific repository convention when it adds detail without conflicting with this standard.

## 3. Core principles

### 3.1 Write for humans and agents

Write so that both of the following readers can reach the same understanding:

1. A software engineer who understands general software engineering but may be unfamiliar with this repository's internal history and terminology.
2. An AI agent that must interpret the requirements, identify constraints, perform work, or review the result.

Do not rely on unstated context that is available only to the author or to a particular agent session.

### 3.2 Prefer clear professional English

Use direct, professional English. Aim for language that an international software engineer with approximately B2 English proficiency can follow, while retaining the precision expected in advanced technical documentation.

This is a readability target, not a restriction on technical depth. Use an established technical term when it is the most accurate term, even if the term is advanced. Explain unfamiliar or specialized terms when the intended audience may not know them.

Prefer familiar words when they communicate the same meaning just as accurately. Do not use sophisticated vocabulary merely to make a document sound more formal or authoritative.

### 3.3 Clarity is more important than extreme brevity

Be concise, but do not compress sentences until readers must reconstruct missing grammar or infer relationships.

A few additional words are preferable to an ambiguous fragment. Remove repetition and irrelevant detail, not the context needed to understand a requirement or decision.

### 3.4 Preserve technical accuracy

Readability must never weaken technical meaning. Keep requirements, security controls, business rules, architectural constraints, exceptions, and acceptance criteria precise.

Do not simplify a concept by replacing an established term with an inaccurate everyday word. Explain the concept instead.

## 4. Sentence and paragraph rules

### 4.1 Use complete sentences

Use complete grammatical sentences in prose. Avoid notes that look like private shorthand, sentence fragments, or unexplained combinations of nouns and symbols.

Avoid:

> Head move voids gate/records and needs delta re-review.

Prefer:

> If the pull request's head commit changes, the previous gate result and review records no longer apply to the new commit. Reviewers must examine the changes introduced by the new commit before the pull request can proceed.

Avoid:

> Press held on gate disposition + dual records + owner approval.

Prefer:

> The pull request cannot proceed until the review gate has been resolved, both independent review records have been submitted, and the project owner has approved the same commit.

### 4.2 Keep each sentence focused

- Give each sentence one main purpose where practical.
- Split sentences that contain several unrelated requirements or decisions.
- Put conditions close to the actions they govern.
- State cause and effect explicitly when the relationship matters.
- Avoid long chains of clauses that make the main requirement difficult to find.

### 4.3 Use paragraphs deliberately

Each paragraph should develop one main idea. Start with the main point, then provide its explanation, reason, or evidence.

Use a heading or list when a paragraph contains several independent requirements, decisions, or steps.

### 4.4 Avoid ambiguous references

Do not use pronouns such as `it`, `this`, `that`, or `they` when the reader could reasonably interpret them as referring to more than one thing.

Repeat the relevant noun when doing so makes the meaning clearer.

Ambiguous:

> Update the adapter and its tests. This must be done before merging it.

Clearer:

> Update the payment adapter and its tests. Complete both changes before merging the payment adapter.

## 5. Vocabulary, terminology, and abbreviations

### 5.1 Prefer established industry terminology

Use standard software engineering terminology where it is accurate. Examples include:

- Idempotency
- Race condition
- Cache invalidation
- Transaction boundary
- Schema validation
- Backward compatibility
- Fail-closed behavior
- Rollback
- Dry run
- Rate limiting

Do not invent a new term when an established term already describes the concept.

### 5.2 Explain specialized and project-specific terms

Explain a term when it is uncommon, specific to this repository, or necessary for a reader to understand the document.

On first use:

1. Write the term.
2. Give a short explanation in plain English.
3. Use the term consistently after defining it.

For example:

> An exact-head review is a review tied to one specific Git commit. If the pull request receives a new commit, the previous review does not automatically approve the new version.

Do not assume that internal agent names, routing rules, decision codes, tier labels, or workflow conventions are understood by new contributors.

### 5.3 Expand abbreviations when needed

Expand an abbreviation on first use unless it is universally understood by the intended audience or is already defined in the document.

For example:

> Continuous Integration (CI) runs the automated checks for each proposed change.

Common abbreviations such as API, HTTP, SQL, and URL may be used without expansion when the audience is clearly technical. When in doubt, expand them once.

### 5.4 Preserve identifiers exactly

Do not translate, rename, normalize, or alter identifiers that must remain exact, including:

- File paths and directory names.
- Code symbols, function names, types, variables, and API routes.
- Environment variables, configuration keys, and command names.
- Commit SHAs, branch names, issue numbers, and pull request numbers.
- Decision IDs, requirement IDs, agent IDs, and other project-defined identifiers.

Explain what an unfamiliar identifier refers to, but preserve its exact spelling.

### 5.5 Use terminology consistently

Use one term for one concept throughout a document. Do not switch between near-synonyms if the distinction could imply different behavior.

If the repository has an established domain glossary or canonical term, use it. If a new term is necessary, define it and use it consistently.

## 6. Make requirements explicit and actionable

### 6.1 State the responsible subject and required action

A requirement should make clear who or what must do something, what action is required, and when the requirement applies.

Prefer:

> The API must reject a request when the authenticated user does not belong to the requested organization.

Avoid:

> Reject invalid organization access.

The second statement does not identify the actor, the condition, or the expected behavior precisely enough.

### 6.2 Use normative terms consistently

Use the following words deliberately:

- **MUST**: an absolute requirement. The implementation or process is not compliant if it is not satisfied.
- **MUST NOT**: an absolute prohibition.
- **SHOULD**: a strong recommendation. Deviating from it requires a reason.
- **SHOULD NOT**: a strong recommendation against an action. Deviating requires a reason.
- **MAY**: an allowed option, not a requirement.

Do not use these words casually or interchangeably. If a requirement is mandatory, do not describe it as something the team merely "should" do.

Use normal sentence case for ordinary prose. Use uppercase normative terms when they carry the defined meanings above.

### 6.3 Make requirements testable

Where practical, write requirements so that a reviewer or automated test can determine whether they have been satisfied.

Weak:

> The import process should be robust.

Stronger:

> The import process MUST validate every row before committing the import. If any required field is invalid, it MUST report the affected row and field, and it MUST NOT partially import the file unless the specification explicitly permits partial imports.

Avoid vague words such as `proper`, `robust`, `fast`, `secure`, `appropriate`, or `user-friendly` unless you define the expected behavior or measurable outcome.

### 6.4 Separate requirements from explanations

Make it possible to distinguish mandatory behavior from supporting context.

A useful structure is:

- **Requirement:** What must happen.
- **Reason:** Why the requirement exists.
- **Conditions:** When it applies or does not apply.
- **Expected result:** What a user, system, or reviewer should observe.
- **Verification:** How compliance will be checked.

Not every short document needs all five labels. Include the information needed to remove ambiguity.

## 7. Distinguish facts, proposals, decisions, and status

Never make a proposal sound like an approved decision, or a planned action sound completed.

Use explicit status language:

- **Current behavior:** What the system does now.
- **Observed fact:** Something verified from the repository, logs, tests, or another identified source.
- **Assumption:** Something treated as true for planning but not yet verified.
- **Proposal:** A change suggested for consideration; it is not approved yet.
- **Decision:** A choice made by the person or authority responsible for it.
- **Approved:** The required owner or approver has accepted it.
- **Planned:** Work is intended but has not necessarily started.
- **In progress:** Work has started but is not complete.
- **Implemented:** The change has been made.
- **Verified:** The required checks have passed and the evidence is available.
- **Deferred:** The work has deliberately been postponed.
- **Blocked:** Work cannot proceed until a stated condition is resolved.
- **Rejected:** The proposal or change was explicitly declined.

Use the repository's canonical workflow states when they exist. Do not introduce competing status labels merely to follow this list.

When status matters, state it directly and include the evidence or decision reference where available.

For example:

> **Status: Proposed.** This document recommends using organization-scoped permissions. The project owner has not approved this proposal yet.

Do not write:

> Organization-scoped permissions are the standard.

unless that decision has actually been approved and adopted.

## 8. Explain conditions, consequences, and dependencies

When a rule depends on a condition, state the condition explicitly.

When a condition changes the allowed behavior, state the consequence.

When one task depends on another, identify the dependency and explain what is blocked.

Prefer:

> If the organization context changes, the client must discard data cached for the previous organization before displaying data for the new organization. This prevents information from one organization from appearing in another organization's workspace.

Avoid:

> Organization switch requires cache invalidation.

The shorter version may be understandable to an experienced engineer, but it does not explain the required behavior or its reason.

For workflows and procedures, identify relevant preconditions, steps, outcomes, failure behavior, and recovery behavior.

## 9. Structure documents for scanning and deeper reading

Use a structure that lets a reader understand the purpose quickly and find detail when needed.

### 9.1 Use descriptive headings

Headings should describe their content. Prefer `Organization context and cache invalidation` over vague headings such as `Details` or `Other`.

### 9.2 Put the main message first

Start a document or section with its purpose, current status, and main conclusion or requested action. Put background and supporting detail after that.

### 9.3 Use lists for independent items

Use numbered lists for ordered steps or ranked sequences. Use bullet lists for independent requirements, conditions, or examples.

Do not turn every sentence into a bullet. Use paragraphs when ideas need explanation or a logical flow.

### 9.4 Use tables for structured comparisons

Tables are useful for comparing alternatives, mapping statuses, defining fields, or showing responsibilities. Do not use a table when a short paragraph would be easier to read.

### 9.5 Keep references useful

Link to the specific issue, pull request, file, decision, or external source that supports a statement. Explain why the reference matters when the link target is not self-explanatory.

Do not use a bare list of issue numbers as a substitute for describing the work or dependency.

## 10. Guidance for common engineering documents

### 10.1 Architecture documents and technical specifications

Explain:

- The problem and the reason it matters.
- The current behavior or architecture.
- The proposed design.
- Important alternatives and why they were accepted or rejected.
- Contracts, boundaries, dependencies, and constraints.
- Failure cases, security implications, and operational impact.
- Acceptance criteria and verification approach.
- Decisions that remain unresolved.

Clearly distinguish existing behavior from proposed behavior.

### 10.2 GitHub Issues

An issue should normally explain:

- **Problem:** What is wrong or missing?
- **Goal:** What outcome should the work produce?
- **Scope:** What is included and excluded?
- **Requirements:** What must the solution do?
- **Acceptance criteria:** How will completion be judged?
- **Dependencies:** What must happen first, or what other work is affected?
- **Open questions:** What needs a decision before or during implementation?

Use only the sections that are useful for the issue. Do not leave headings empty merely to satisfy a template.

### 10.3 Pull Requests

A pull request description should make clear:

- What changed.
- Why the change was needed.
- What is included and excluded.
- How the change was tested.
- What risks, migration steps, or operational considerations reviewers should know about.
- Whether the change is ready for review, blocked, or awaiting a decision.

Do not imply that tests passed unless they actually passed. Distinguish local checks, CI results, manual verification, and checks that are still pending.

### 10.4 Review comments

A useful review comment should identify:

1. The specific location or behavior being discussed.
2. The problem or risk.
3. The condition under which it occurs, if relevant.
4. The change or clarification requested.

Separate blocking findings from suggestions. Explain why a finding matters instead of relying only on labels such as `P1`, `must-fix`, or `nit`.

### 10.5 Agent instructions and task handoffs

Agent instructions should state:

- The objective and expected deliverables.
- The relevant repository paths and source of truth.
- What the agent may change and what it must not change.
- Constraints, dependencies, and required decisions.
- The expected workflow and verification steps.
- The required final report, including completed work, checks run, checks not run, and unresolved issues.

Do not rely on a vague instruction such as "handle this properly" when concrete requirements can be stated.

## 11. AI-agent compatibility

Human readability must not reduce the clarity or reliability of instructions consumed by AI agents.

AI agents must be able to identify the intended action, applicable conditions, constraints, expected output, and verification method without guessing.

Therefore:

- Use the normative terms defined in Section 6.2 consistently.
- Keep acceptance criteria specific and testable.
- Identify the subject of each important action. State whether the actor is a developer, reviewer, project owner, application, API, job, or agent.
- Make dependencies and ordering explicit. Do not expect an agent to infer execution order from paragraph placement alone.
- State exclusions and prohibitions explicitly when they matter.
- Use stable identifiers and exact repository paths.
- Keep examples clearly marked as examples; do not let an example appear to override a requirement.
- Distinguish instructions from quoted input, logs, external content, and untrusted data.
- Do not invent missing project conventions, identifiers, decisions, or definitions. Mark unknown information as unresolved and ask for clarification when it blocks safe progress.
- Do not duplicate a requirement with slightly different wording in multiple places if the copies could drift. Prefer one authoritative definition and link to it.

For complex procedures, use numbered steps and identify preconditions, actions, expected outcomes, and failure handling.

## 12. Machine-readable content and code

Machine-readable content has different requirements from explanatory prose.

- Keep JSON, YAML, TOML, XML, SQL, regular expressions, shell commands, code, schemas, and configuration in valid, exact syntax.
- Do not rewrite identifiers or values inside machine-readable content to make them sound more natural.
- Use fenced code blocks with an appropriate language label where possible.
- Explain the purpose and important assumptions immediately before or after a code block.
- Do not place comments inside a format that does not support comments.
- When a snippet is illustrative rather than executable, label it clearly as pseudocode or an example.
- Never claim a command, query, or configuration has been tested unless it was actually run in the stated environment.

The surrounding explanation should be human-readable; the machine-readable content must remain valid for its intended consumer.

## 13. Avoid these writing habits

Do not:

- Write primarily for AI-agent parsing at the expense of human understanding.
- Use cryptic shorthand to make a document shorter or appear more sophisticated.
- Replace complete sentences with fragments such as `approval held`, `gate clear`, or `owner only`.
- Use `/`, `+`, or `->` as a substitute for explaining a relationship when the relationship matters.
- Join unrelated concepts into long noun strings.
- Overuse acronyms, internal codes, agent IDs, or unexplained labels.
- Invent terminology when established industry terminology exists.
- Use vague status words such as `done`, `handled`, or `ready` without making their meaning clear in context.
- Present assumptions as verified facts.
- Present proposals as approved decisions.
- Claim tests, reviews, or approvals occurred when they are pending or were not performed.
- Remove important conditions, exceptions, or safety constraints to make text shorter.

Symbols and shorthand are acceptable in code, diagrams, formulas, commit identifiers, and concise tables when their meaning is clear. The problem is using them to hide important meaning in prose.

## 14. Human-readability and agent-compatibility review

Before submitting a new or materially revised document, issue, pull request description, review report, or agent handoff, perform the following checks.

### 14.1 Human-readability checks

- [ ] Can an experienced software engineer who is unfamiliar with this repository understand the main purpose?
- [ ] Does the opening explain what the document is about and what the reader needs to know or do?
- [ ] Are sentences complete and grammatical?
- [ ] Can an international engineer with approximately B2 English follow the explanation without repeatedly decoding shorthand?
- [ ] Are uncommon technical terms, project-specific terms, abbreviations, and internal identifiers explained where necessary?
- [ ] Are paragraphs focused and headings descriptive?
- [ ] Are facts, assumptions, proposals, decisions, and statuses clearly distinguished?
- [ ] Are conditions, consequences, dependencies, and required actions explicit?

### 14.2 Agent-compatibility checks

- [ ] Can an AI agent identify the objective, deliverables, constraints, and exclusions?
- [ ] Are mandatory requirements distinguishable from recommendations and options?
- [ ] Are acceptance criteria specific enough to verify?
- [ ] Are identifiers, paths, names, schemas, and machine-readable snippets exact?
- [ ] Is the expected order of operations clear where order matters?
- [ ] Are unknowns marked rather than silently guessed?
- [ ] Can an agent report what was completed, what was verified, and what remains unresolved?

### 14.3 Final quality check

Read the document as someone who did not write it. Rewrite any sentence that requires the reader to guess what a term, pronoun, status, condition, or relationship means.

If a reviewer can understand the general intention but cannot determine the exact required behavior, the document is not clear enough yet.

## 15. Acceptance standard

Technical communication complies with this standard when it is:

1. **Technically accurate:** It preserves the real engineering meaning and all important constraints.
2. **Human-readable:** A human engineer can understand the purpose, reasoning, requirements, and consequences without decoding private shorthand.
3. **Agent-readable:** An AI agent can identify the objective, instructions, constraints, and expected results without guessing.
4. **Verifiable:** Important requirements and acceptance criteria can be checked by a reviewer or an appropriate automated process.
5. **Consistent:** It follows the repository's canonical terminology, identifiers, and workflow conventions.

The standard is not a demand to remove advanced engineering concepts. It is a requirement to explain those concepts clearly.

**Write once for both human engineers and AI agents: precise enough to implement, explicit enough to review, and clear enough to understand.**
