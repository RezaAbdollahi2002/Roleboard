# Roleboard

**A local-first workspace for finding jobs, checking résumé evidence and practicing interviews.** Search public employer boards in parallel, inspect each score and decide which drafts to prepare. The applicant controls submission.

[Open Roleboard](https://roleboard-job-desk.simonabdollahi.chatgpt.site/) · [Getting started](#getting-started) · [Your AI connection](#your-ai-connection) · [Scoring](#scoring) · [Interview practice](#interview-practice) · [Desktop helper](#desktop-helper) · [Engineering notes](#engineering-notes)

## Getting started

Try the public website with sample jobs, or use the desktop version for local Ollama models.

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

## Your AI connection

Open **AI settings** in the sidebar. Each tab starts disconnected. Roleboard includes no shared inference account. You can search, score and prepare drafts without one. **Ask Roleboard** supports typed questions, microphone input and read-aloud replies. When disconnected it uses a searchable guide. With AI connected, the guide, current page name and recent chat messages go to that model.

| Choice | How to connect | Processing |
| --- | --- | --- |
| Cloud | Search the OpenRouter catalog or enter a provider/model ID. Choose **Connect with OpenRouter**, authorize your own account in the new tab and return to Roleboard. Review your credit limit and expiration first. | Direct browser requests to OpenRouter and your chosen model provider. Check their pricing and retention terms. |
| Browser AI | Select **Browser AI** and connect on a browser that offers the LanguageModel API. A model download may be required. | In the browser on compatible devices. |
| Ollama | Run [Ollama](https://ollama.com/) with cloud features disabled. Check `ollama list`, run the Python app above and choose an installed local model under **AI settings → Ollama** on localhost. | The desktop service checks the installed list for each request and contacts only loopback port 11434. The public site has no Ollama bridge. |

Cloud authorization uses [OpenRouter PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth) and a one-time, state-checked response between tabs. The original tab keeps its connection in memory. Reloading or disconnecting clears it locally. Revoke an issued key in your provider account if needed. Never put a key in chat or a résumé.

Use **Suggest related titles**, **Explain this job**, **Suggest résumé edits**, **Application checklist** and **Explain report** to ask the same model about different tasks. Each action previews its input before you send it. The résumé action can include your entire original résumé and verified facts. Only aggregate counts go to the report tool. Verify any wording yourself. A model cannot change scores, approve drafts or submit applications.

## Interview practice

1. Open **Interview prep**. Search by job title, company or location and choose a result. Jobs must have details. Archived jobs and links awaiting details are excluded. The tracker suggests a round based on your stage. You can override the round and role family. Each track has a study note, video, text and book.
2. Choose a speech option. On-device English may require a language pack. Browser speech may send microphone audio to a browser service. Optional Whisper sends audio clips through your own OpenRouter account for transcription and may cost extra. This choice is independent of the interview model. Read-aloud starts with a local English voice. If none is available, choose **Browser voice** or, with OpenRouter connected, **Voxtral**. Browser voice may send reply text to the browser service. Voxtral sends text to your provider and can cost credits per playback. Chat and interview voice choices are separate.
3. Leave the camera checked for a mirrored live preview or disable it before starting. You can switch it off in the room. Roleboard never records video or sends camera frames. The microphone opens when you choose **Answer**. Speak, then choose **Finish answer**. There is no typed response field. A turn is limited to two minutes or less if your speech service ends it sooner.
4. Ari asks three main questions with a follow-up after the first answer. With AI connected, starting shares the role, job description, focus, selected skill and spoken answer transcripts with that model. Guided practice uses scripted questions and rule-based feedback when disconnected. A failed inference is flagged and uses a guided prompt. Both modes support replay and skipping.
5. End the interview to see your notes. You can request a summary from the connected model and download notes before leaving. Roleboard excludes audio, video and transcripts from workspace storage and sync. Switching tabs stops capture. Microphone, camera and speech availability depend on your device and browser permissions.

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
| [AI and voice](web/intelligence.js) | Per-tab model connections, request cancellation, contextual prompts and separate opt-in transcription |
| [Search worker](web/parse-worker.js) | Normalizes provider formats and parses requirements off the UI thread |
| [FastAPI](desktop/main.py) | Async read-only job retrieval with in-flight request sharing, bounded caching and optional local inference |
| [Hosted worker](worker/index.js) | Same browser client, allowlisted public feeds and optional account-scoped status sync |
| [Database](drizzle/0000_status.sql) | Owner and job key, status, score and update time |
| [Desktop companion](companion/agent.js) | Concurrent tasks with exact destination checks, field constraints and failure isolation |

The scheduler runs up to four board requests concurrently. Failed sources appear in the report without discarding successful responses. Feeds have deadlines and a 10 MB response cap. Job IDs or canonical posting links merge duplicates. Scoring and document storage stay in the browser. Optional AI and speech features use the connections above. The app has no employer submission endpoint.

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

Tests cover provider normalization, score integrity, URL boundaries, CSV handling, concurrent failures, owner isolation, personal model isolation, authorization callback checks, local inference boundaries, canceled microphone and camera streams and the helper's interaction limits. They use synthetic records and mocked network services. The benchmark times 20 batches of 1,000 pre-parsed fictional roles after three warmups. Compare median and p95 results on the same machine. Actual retrieval, parsing and rendering are separate costs. Use the in-app search report to inspect live provider latency.

### Next experiments

Measure parsing accuracy against a hand-labeled set of postings. Compare the existing score with reviewer judgments before changing weights. Test the companion against permitted employer sandboxes. Explore a direct, explicitly paired screen review for a second device while keeping document storage on the original computer.

[Lucide icon license](web/lucide-license.txt) · [PDF.js](https://github.com/mozilla/pdf.js)
