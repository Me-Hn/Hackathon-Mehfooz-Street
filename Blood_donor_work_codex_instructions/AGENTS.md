# Mehfooz Street: Agent Instructions

## Project
Mehfooz Street is an EXISTING, working MVP (hackathon project):
- A citizen requests an ambulance.
- Dispatchers of ambulance organizations (e.g. Chhipa, Edhi) handle it; if one is busy, another can take it.
- After pickup, the hospital is told what to prepare.

Current task: ADD a blood donor feature to this system. Do not rebuild anything.

## Keep it simple (most important rule)
- Write the smallest change that fully works. If 3 lines do it, do not write 30.
- Reuse the existing stack, folders, auth, components, styles and naming.
- No new dependencies, services or frameworks without asking first.
- No new abstractions (base classes, generic helpers, repository layers) for a single use.
- No features, fields, settings or screens that the step file does not ask for.
- No refactoring, renaming or reformatting of unrelated code.
- Do not change the existing ambulance flow. Touch shared files only to plug the feature in.
- Never delete or reset existing data. Migrations must be additive.

Simple does NOT mean skipping input validation, permission checks or error handling.

## How to work
1. Read `docs/blood/00-overview.md` first.
2. Do steps 01 to 05 in order. Read each step file fully before coding.
3. A step is finished only when every "Done when" item is true and you have verified it by running the code.
4. Then tick it in the Progress list of the overview, add 2-3 lines under Notes, and continue to the next step without waiting.
5. If the repo uses git, commit after each step. Do not push.
6. If resuming, start from the first unticked step.

## Stop and ask only if
- A new dependency or paid service seems necessary.
- Existing behaviour or data would have to change.
- The codebase contradicts these files in a way that changes the design.
- Something still fails after two different fix attempts.

Never fake a passing result. Say exactly what was not verified.
