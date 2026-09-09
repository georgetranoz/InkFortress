/** Isolated signed-in UI fixture. Never used by npm start or production.
 * Auth itself is exercised through real HTTP registration/login/recovery tests.
 * This harness supplies a disposable account for browser testing without user credentials.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync } from 'node:crypto';
import { createApp } from '../server/app.mjs';
const dataDir = mkdtempSync(join(tmpdir(), 'inkfortress-ui-'));
const server = createApp({dataDir, env:{PUBLIC_BASE_URL:'http://terminal.local:4173'}});
const db = new DatabaseSync(join(dataDir,'inkfortress.sqlite'));
const id = randomBytes(24).toString('hex');
const token = randomBytes(24).toString('hex');
const salt = randomBytes(24).toString('hex');
db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(id,'author-fixture@example.invalid',`${salt}:${scryptSync(randomBytes(32),salt,64).toString('hex')}`,'unavailable',new Date().toISOString());
db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(token,id,randomBytes(24).toString('hex'),Date.now()+86400000);
db.close();
server.prependListener('request',req=>{req.headers.cookie=`inkfortress_session=${token}`;});
server.listen(Number(process.env.PORT || 4173), '0.0.0.0',()=>console.log('Isolated author workflow fixture ready. No live provider credentials loaded.'));
