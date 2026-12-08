# Agent guide

## Product

Kitano meal planner is a static web application in Dutch. The user selects
breakfast, lunch, and dinner recipes for Monday to Sunday. The application
makes a PDF file. The PDF file has a shopping list and one recipe on each page.

## Language

- Write all text that the user sees in Dutch. This includes the user
  interface, error messages, and the PDF.
- Write code, commit messages, branch names, issues, pull requests, and
  developer documents in English.
- Put Dutch user interface text in the message catalog in `public/messages.js`.

## Files

- `public/recipes.json`: the recipe data. Edit this file manually.
- The original recipes are not in the repository. Compare each change to
  `public/recipes.json` with the original recipe.
- `data/candidates.json`: converted recipes that nobody reviewed yet. The site
  does not publish this file. To accept a candidate, compare it with its
  `source` and solve its `review` items. Then use `scripts/apply_review.py` to
  approve it, which moves it to `public/recipes.json`.
- `data/rejected.json`: the candidates that the owner rejected. Do not add them
  again.
- `scripts/apply_review.py`: the commands for the review of the candidates
  (`next`, `decide`, and `apply`). Save a decision only if the owner made it.
- `schemas/schema.json`: the rules for the recipe data.
- `schemas/shopping-list.schema.json` and `docs/shopping-list-format.md`: the
  JSON format of the shopping-list download. Other programs read it. Do not
  make a breaking change in version 1; follow the compatibility rules in the
  format document.
- `scripts/validate_recipes.py`: the script that checks the recipe data and the
  candidates.
- `tests/`: the tests. `tests/test_browser.py` has the browser tests for the
  application. The other files test the scripts.
- `public/index.html`, `public/styles.css`, and the ES modules in `public/`:
  the browser application. `app.js` renders the pages and handles the events.
  `state.js` has the shared page state. `plan.js` has the plan keys, the
  storage, and the share links. `planning.js` has the move rules.
  `recipes.js` has the recipe helpers. `shopping.js` makes the shopping list.
  `shopping-export.js` makes the JSON file of the shopping list.
  `pdf.js` makes the PDF files. `messages.js` has the Dutch text.
- `public/version.txt`: the version marker. The deployment and release
  workflows write the CalVer version into this file.
- `scripts/stamp_assets.py`: adds the CalVer version to the script and
  stylesheet URLs of the pages and to the module imports of the scripts during
  the Pages deployment. Do not add a version to these URLs manually.
- `package.json`, `package-lock.json`, `public/vendor/`: the browser
  libraries. Do not load code from other hosts. After a version change, run
  `npm ci --ignore-scripts` and `python3 scripts/vendor_dependencies.py`.
- `Dockerfile`, `nginx.conf`: the container. Nginx serves the static files.
- `nginx/security-headers.conf`: the security headers. Include this file in
  the server block and in each `location` block that sets headers.
- `scripts/release.py`: the script that makes the commit versions, the tags,
  and the release notes. The same commit always gets the same version.
- `.github/workflows/`: CI, Pages deployment, commit version tags, and releases.
- `docs/plan.md`: open work and completed features. Read it before you change
  the architecture.
- `docs/adr/`: the architecture decision records. Read them before you change
  the architecture. Write a new record for each new architecture decision. Do
  not change an accepted record. Mark it as superseded.

## Constraints

- Do not add a database, accounts, analytics, tracking, or server storage.
- Keep the weekly plan only in the browser `localStorage` or in a share link.
- Do not show recipe text as HTML.
- Keep `plan.js`, `recipes.js`, `shopping.js`, `shopping-export.js`, and
  `messages.js` free of `document`, `window`, `localStorage`, and `state.js`
  when they load. shop-at-picnic runs copies of them in Node.js. Use the page
  only inside functions that only the browser calls.
- Do not use inline scripts, inline styles, `style` attributes, or event
  handler attributes in the pages. The Content Security Policy blocks them.
- Keep the CSP `<meta>` element of each page equal to the policy in
  `nginx/security-headers.conf`. `scripts/check_page_security.py` checks this.

## Domain rules

- The user can select each recipe only one time in a week.
- An empty meal slot is correct.
- There are three meals a day and no snacks. A recipe must be filling until the
  next meal. Reject a candidate that is too light to be a meal.
- A multi-day recipe uses its `days` value. The planner puts the recipe on the
  selected day and on each second day after it.
- Staples (`STAPLES` in `public/shopping.js`) are never on the shopping list.
  Change the list only together with `docs/design/shopping-list-staples.md`.
- The shopping list adds quantities only when the unit and the normalized
  ingredient name are the same. It does not add a needed quantity to an
  optional quantity. It shows the optional quantity under "Optioneel".

## Checks

Do these steps before you commit:

1. Run `pre-commit install` one time for each clone.
2. Run `pre-commit run --all-files`. This step checks the recipe data. It
   also checks the GitHub Actions workflows with actionlint and zizmor. Pin
   each action in a workflow to a commit SHA, with the version in a comment.
3. If the change affects the application, the data, the deployment, or the
   release tooling, run all tests:
   `uv run --no-project --with-requirements tests/requirements.txt pytest tests`.
   Before the first run, install the browser with
   `uv run --no-project --with-requirements tests/requirements.txt python -m playwright install chromium`.
4. If the change affects data or deployment, run
   `docker build -t kitano-meal-planner .`.

CI runs the same pre-commit checks and browser tests. To see the application,
run `docker run --rm -p 8080:80 kitano-meal-planner`. Then open
`http://localhost:8080`.

## Changes

- Make small commits. Use Conventional Commits in English.
- Do not commit secrets, local state, or branding without a license.
- If a change affects behavior, architecture, deployment, privacy, licensing,
  or the contributor workflow, update all documents that describe it. Do this
  in the same change. These documents are `README.md`, `CONTRIBUTING.md`,
  `docs/plan.md`, `docs/architecture.md`, and the policy files.
