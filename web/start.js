import { gmailReturn } from './inbox.js';
import { finishAuthorization } from './intelligence.js';
if (!gmailReturn() && !finishAuthorization()) await import('./app.js');
