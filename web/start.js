import { finishAuthorization } from './intelligence.js';
if (!finishAuthorization()) await import('./app.js');
