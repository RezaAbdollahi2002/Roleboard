// Keep the last practice in memory, without copying it into a model conversation.
import { download } from './imports.js';
let last;
export const forgetStudy = () => {
  last = null;
};
export function practiceRows(history) {
  const rows = [];
  for (const [speaker, text] of history) {
    if (speaker === 'Ari') rows.push({ question: text });
    if (!rows.length) continue;
    if (speaker === 'You') rows.at(-1).answer = text;
    if (speaker === 'Feedback') rows.at(-1).feedback = text;
  }
  return rows;
}
export function summarize(history) {
  const rows = practiceRows(history),
    answers = rows.filter((q) => q.answer);
  if (!rows.length) return 'The interview ended before the first question.';
  const brief = rows.map(
    (r, i) =>
      `${i + 1}. ${r.question}\n${r.answer ? 'Your answer began with “' + r.answer.slice(0, 160) + (r.answer.length > 160 ? '…' : '') + '”' : 'No spoken answer recorded.'}${r.feedback ? '\nCoaching · ' + r.feedback : ''}`,
  );
  return `You answered ${answers.length} of ${rows.length} prompts, including any follow-ups.\n\n${brief.join('\n\n')}`;
}
export function keepPractice(p) {
  last = {
    context: { role: p.context.role, company: p.context.company, focus: p.context.focus },
    history: p.history,
    date: new Date().toLocaleDateString(),
  };
}
export const studyReady = () => !!last?.history.some(([a]) => a === 'Ari');
export function studyMessage() {
  if (!studyReady())
    return 'Finish a practice interview first, then ask me for a study document in this tab.';
  const rows = practiceRows(last.history);
  return `I prepared a printable study guide for ${last.context.role} at ${last.context.company}. It includes ${rows.length} prompts, your answers, available feedback and space to improve each response. Download the document and open it in a browser to print or save as PDF. This tab keeps only the latest session.`;
}
export function studyDocument({ context, history, date }) {
  const e = (t) =>
    String(t || '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;');
  const rows = practiceRows(history),
    summary = history.find(([speaker]) => speaker === 'Summary')?.[1];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>Interview study guide</title><style>body{max-width:760px;margin:auto;padding:5%;font:16px/1.55 system-ui;color:#18203c}p{white-space:pre-wrap;overflow-wrap:anywhere}header{border-bottom:3px solid #5641bf}b,small{color:#5947bb}section{border-bottom:1px solid #bfc2d4;padding:16px 0;break-inside:avoid}aside{background:#f2f0ff;padding:16px}h1,h2{line-height:1.2;overflow-wrap:anywhere}h2{font-size:20px}.lines{height:68px;border-bottom:1px solid #bcc0cc}</style></head><body>
 <header><b>ROLEBOARD · INTERVIEW STUDY GUIDE</b><h1>${e(context.role)}</h1><p>${e(context.company)} · ${e(context.focus)} · ${e(date)}</p></header>
 <p>Cover your answers first. Answer each prompt aloud, compare it with the transcript and revise one specific detail. Check any transcription errors and verify the feedback before relying on it.</p>
 ${summary ? `<aside><b>Interview summary</b><p>${e(summary)}</p></aside>` : ''}
 ${rows.map((r, i) => `<section><small>PROMPT ${i + 1}</small><h2>${e(r.question)}</h2><b>My answer</b><p>${e(r.answer || 'No spoken answer recorded. Try this prompt again.')}</p>${r.feedback ? `<aside><b>Coaching</b><p>${e(r.feedback)}</p></aside>` : ''}<p>What would I change? Which decision or result could I explain more clearly?</p><div class="lines"></div></section>`).join('')}
 </body></html>`;
}
export function downloadStudy() {
  if (studyReady()) download('Roleboard-interview-study-guide.html', studyDocument(last), 'text/html');
}
