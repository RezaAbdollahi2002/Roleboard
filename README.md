# Roleboard

**A local-first workspace for finding jobs, checking résumé evidence and practicing interviews.** Search public employer boards in parallel, inspect each score and decide which drafts to prepare. The applicant controls submission.

[Getting started](#getting-started) · [Scoring](#scoring) · [Interview practice](#interview-practice) · [Desktop helper](#desktop-helper) · [Engineering notes](#engineering-notes)

## Getting started

Run the Python app on your computer with Python 3.12 and Node.js 24. The Node dependency supplies a local PDF reader. Without it, text and DOCX import still work.

```sh
npm ci --ignore-scripts
python -m venv .venv
```

Activate your environment with `.venv\Scripts\Activate.ps1` in Windows PowerShell or `source .venv/bin/activate` on macOS and Linux.

```sh
python -m pip install -r requirements.txt
python -m uvicorn desktop.main:app --host 127.0.0.1 --port 8000
```

Open [Roleboard on localhost](http://127.0.0.1:8000). Keep the server bound to your own computer. The **sample workspace** has 16 fictional roles, a fictional résumé and real calculations. Switch to **My workspace** to start a personal search.

1. In **Find jobs**, choose the providers and employer boards to search. Replace the example board names with the companies you follow. Set role families, custom titles, title exclusions, locations, annual USD pay and work arrangements. Blank preferences stay open. Unknown pay or location stays visible for review.
2. To add one job, select **Import job**, paste its HTTPS link and choose **Look up job**. Check the imported fields. Other hosts support saving just a link or pasting the posting. A CSV with `title,company,url,location,mode,description` can import up to 200 jobs.
3. In **My profile**, paste your résumé or load text, Markdown, DOCX or a PDF with selectable text. Correct extraction errors and confirm any supporting facts. Device storage is optional. With storage off, reloading clears the personal workspace.
4. Open a job, read the evidence and correct the criteria. Review the tailored text and export TXT or print to PDF. **Approve draft** records your review of this version. In **Applications**, select multiple approved drafts to prepare local checklists together. Complete and submit on the employer's site yourself.
5. Update your stage in **Applications** and choose **Practice**. Use **Reports** for coverage, gaps and source timings. CSV reports are created locally.

### Sources

| Provider | Example board name | Data source |
| --- | --- | --- |
| Greenhouse | `figma` | [Job Board API](https://developers.greenhouse.io/job-board.html) |
| Ashby | `notion` | [Public job postings](https://developers.ashbyhq.com/docs/public-job-posting-api) |
| Lever | `palantir` | [Postings API](https://github.com/lever/postings-api) |

Search covers selected public boards. Employers can change board names and remove postings. Earlier results remain in your workspace, so check the employer's listing before applying. No account credentials or LinkedIn connection are needed. Unsupported sites never become general server-side fetch targets.

## Scoring

Every distinct detected skill receives a weight of 2 for a required term or 1 for a preferred or unclassified term. The score is the rounded percentage of supported weight. Repeating a word cannot increase its weight.

For a job requiring Python and SQL with Kafka preferred, Python alone covers 2 of 5 points, or 40%. If a verified course project provides evidence for SQL, profile coverage reaches 80%. A draft reaches 80% only if it includes both supported terms. Adding Kafka without evidence earns nothing.

| Measure | What earns credit |
| --- | --- |
| Original résumé | Evidence found in the master text |
| Profile fit | Evidence in the master text or additional confirmed facts |
| Draft | Supported evidence actually present in that draft. Before editing, the UI labels its estimate as projected. |

Strong starts at 80%, possible at 55%. A missing required term at or above 55% triggers review. Lower coverage is a stretch. Conflicting or unclear preferences also trigger review. Missing résumés and descriptions with no detected criteria remain unscored.

This is a transparent vocabulary baseline. It can misread context, negation or section headings. Review the quotations and edit the criteria. Check years, degrees, work eligibility and depth of expertise yourself. These percentages cannot estimate hiring odds or reproduce an employer's screening model.

Tailoring reorders related bullets, highlights relevant skills and inserts verified evidence. It produces editable text and keeps the original intact. Dates, accomplishments and numerical claims still require your review.

## Interview practice

The tracker proposes role fit, recruiter screening, a technical round, a final interview or an offer conversation. Override the round or job family as needed. Each track includes a problem, follow-up questions, a study note, a video, a text reference and a book. Answers and feedback stay in the session unless you download notes.

- **Start practice** uses an adaptive script. It checks features of the answer such as a concrete outcome or verification step. It cannot certify technical correctness.
- **Use local AI** can run an on-device browser model where supported. If the browser offers a download, the app asks first. For Python, start a local [Ollama](https://ollama.com/) service, check `ollama list` and set `ROLEBOARD_MODEL` to an installed local model name before starting Uvicorn. Use `$env:ROLEBOARD_MODEL="model-name"` in PowerShell or `export ROLEBOARD_MODEL="model-name"` in a POSIX shell. Use a local model with cloud features disabled. The Python API contacts loopback port 11434. Failed inference falls back to guided feedback.
- Voice input uses on-device English dictation only. Read-aloud requires an available local English voice. Text always works.

## Desktop helper

The optional Chrome extension in [companion](companion) is experimental. It supports direct Greenhouse and Lever job pages with recognizable contact inputs. Its matching rules have been tested with synthetic forms. Verify each destination and use it only where the employer permits assisted filling.

1. In Chrome, visit `chrome://extensions`, enable developer mode, choose **Load unpacked** and select the `companion` directory.
2. Open Roleboard in a regular tab. Choose one to four approved drafts in **Applications**, then **Watch in Chrome**. Keep that dialog open and click the extension's toolbar action.
3. Confirm the listed destinations and contact values in the review tab. The helper never infers name components. Select each job explicitly and grant access to the selected hosts only if you wish to proceed.
4. Each task opens a visible window, checks its destination and tries to fill empty, uniquely labeled contact fields. A changed address, verification screen or unfamiliar form may require manual entry. The helper requests removal of optional host access after the run. Stopping prevents pending work and leaves existing entries in place.

Employer pages can capture contact data as soon as a field changes. The helper has no click, keypress, upload or submit action. You attach files, handle screening questions and consents, check all answers and press the employer's submit button. Ashby and custom domains use local checklists and manual transfer.

## Engineering notes

| Component | Responsibility |
| --- | --- |
| [Browser](web) | Local document extraction, matching, chart filters, exports, interview state and approval checks |
| [Search worker](web/parse-worker.js) | Normalizes provider formats and parses requirements off the UI thread |
| [FastAPI](desktop/main.py) | Async read-only job retrieval with in-flight request sharing, bounded caching and optional local inference |
| [Hosted worker](worker/index.js) | Same browser client, allowlisted public feeds and optional account-scoped status sync |
| [Database](drizzle/0000_status.sql) | Owner and job key, status, score and update time |
| [Desktop companion](companion/agent.js) | Concurrent tasks with exact destination checks, field constraints and failure isolation |

The scheduler runs up to four board requests concurrently. Failed sources appear in the report without discarding successful responses. Feeds have deadlines and a 10 MB response cap. Job IDs or canonical posting links merge duplicates. Inspected postings, documents and scoring stay in the browser. The app has no employer submission endpoint.

### Privacy and deployment

- The personal workspace starts in memory. Opting into device storage saves a snapshot in IndexedDB in that browser profile. It is accessible to anyone with access to that profile. Turning storage off removes the saved workspace. Downloaded documents and clipboard content are separate.
- The hosted version can sync status and profile scores on user actions. The API accepts only a SHA-256 posting identifier, stage and score. The server adds account ownership and time. Public job links can be guessed, so a digest should still be treated as private. A second device can reconnect status by searching the same boards. Approvals remain tied to a locally reviewed draft. Remote document viewing is outside this release.
- The hosted worker requires a trusted gateway that authenticates users, strips spoofed identity headers and sets `oai-authenticated-user-id`. Bind its private SQLite-compatible D1 database as `DB` and apply the migration before enabling sync. This source distribution omits the owner's hosting manifest and all user data.
- `npm run dev` runs the worker on [localhost port 5173](http://127.0.0.1:5173) with a **mock identity and temporary in-memory database**. It is only a development harness. Keep it private and bound to loopback. The FastAPI runtime disables cloud sync.

### Checks and performance

```sh
npm run build
npm run validate
npm test
python -m unittest discover -s tests -v
node scripts/benchmark.mjs
```

Tests cover provider normalization, score integrity, URL boundaries, CSV handling, concurrent failures, owner isolation, local model fallback and the helper's interaction limits. They use synthetic records and mocked network services. The benchmark times 20 batches of 1,000 pre-parsed fictional roles after three warmups. Compare median and p95 results on the same machine. Actual retrieval, parsing and rendering are separate costs. Use the in-app search report to inspect live provider latency.

### Next experiments

Measure parsing accuracy against a hand-labeled set of postings. Compare the existing score with reviewer judgments before changing weights. Test the companion against permitted employer sandboxes. Explore a direct, explicitly paired screen review for a second device while keeping document storage on the original computer.

[Lucide icon license](web/lucide-license.txt) · [PDF.js](https://github.com/mozilla/pdf.js)
