# Repository Guidelines

## Project Structure

The workspace is empty apart from this guide. No source tree, test suite, or asset directory has been established. The following conventions are starting points for the first contributions.

Follow the chosen framework’s standard layout. If it leaves the layout open, place application code in `src/`, automated tests in `tests/`, and static files in `assets/`. Group related code by feature. For example, pair `src/contacts/` with `tests/contacts/` so contributors can find the corresponding tests quickly.

## Development and Build Commands

No build, run, or test commands are configured yet. When introducing the first runnable component, add a `README.md` with the required runtime version and exact commands to install dependencies, start the application, run tests, and build a release if applicable. Verify the instructions from a clean checkout.

## Coding Style and Naming

Use the language’s standard formatter and indentation rules. Include shared formatter and linter settings with the first implementation. Choose descriptive names that reflect CRM operations, such as `findContactByEmail` in a language that uses camel case. Keep formatting changes separate from functional edits.

## Testing

No test framework or coverage threshold is configured. Use the selected framework’s test discovery conventions. Name tests after observable behavior, such as “rejects a duplicate contact email” if uniqueness is required. Include a regression test with each bug fix and document how to run it independently.

## Commits and Pull Requests

No Git history is available to establish a commit convention. Use short, imperative subjects such as `Validate contact email addresses`. Keep each commit focused on one change.

In each pull request, explain the behavior change, link any related issue, and list the checks run and their results. Include screenshots for visible interface changes.

## Configuration and Customer Data

Keep credentials and local configuration out of version control. Use synthetic contact records in tests, screenshots, and examples.