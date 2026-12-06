// Testes das regras de segurança do Firestore (firestore.rules), no emulador.
// Rode com:  npm run test:regras   (precisa de Java instalado)
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  initializeTestEnvironment, assertFails, assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection,
} from 'firebase/firestore';

const PROJETO = 'demo-escala';
let env;

// Mesmo cálculo do app: SHA-256 de "projeto|nome normalizado|dígitos".
const ficha = (t) => createHash('sha256').update(PROJETO + '|' + t).digest('hex');
const ANA = ficha('ana|1234');

before(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJETO,
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
after(async () => { await env.cleanup(); });

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins/adm1'), { email: 'adm@exemplo.com', name: 'Adm' });
    await setDoc(doc(db, 'volunteers/ana'), { name: 'Ana Souza', nick: '', active: true });
    await setDoc(doc(db, 'volunteers/bia'), { name: 'Bia Lima', nick: '', active: true });
    await setDoc(doc(db, 'volPrivate/ana'), { phone4: '1234' });
    await setDoc(doc(db, 'volPrivate/bia'), { phone4: '9876' });
    await setDoc(doc(db, 'volKeys/' + ANA), { vols: ['ana'] });
    await setDoc(doc(db, 'avail/2026-12'), { byVol: { bia: { days: ['x'] } } });
    await setDoc(doc(db, 'months/2026-12'), {
      openedAt: 1, closesAt: 2,
      schedule: { published: true, generatedAt: 1, slots: { k: { r: ['ana'] } }, leaders: { k: 'ana' } },
    });
    await setDoc(doc(db, 'months/2027-01'), {
      schedule: { published: false, generatedAt: 1, slots: { k: { r: ['ana'] } }, leaders: {} },
    });
  });
});

const visitante = () => env.authenticatedContext('anon1', { firebase: { sign_in_provider: 'anonymous' } }).firestore();
const admin = () => env.authenticatedContext('adm1', { email: 'adm@exemplo.com' }).firestore();
async function anaLogada() {
  const db = visitante();
  await setDoc(doc(db, 'sessions/anon1'), { vol: 'ana', key: ANA, at: 1 });
  return db;
}

test('visitante sem login de voluntário não lê nada', async () => {
  const db = visitante();
  for (const c of ['volunteers', 'avail', 'months', 'roles', 'events', 'volPrivate', 'log']) {
    await assertFails(getDocs(collection(db, c)));
  }
  await assertFails(getDoc(doc(db, 'volPrivate/ana')));
});

test('visitante não consegue listar as fichas de login', async () => {
  await assertFails(getDocs(collection(visitante(), 'volKeys')));
});

test('visitante confere uma ficha por vez, mas não grava', async () => {
  const db = visitante();
  await assertSucceeds(getDoc(doc(db, 'volKeys/' + ANA)));
  await assertFails(setDoc(doc(db, 'volKeys/' + ficha('eu|0000')), { vols: ['ana'] }));
});

test('visitante não grava disponibilidade nem escala', async () => {
  const db = visitante();
  await assertFails(setDoc(doc(db, 'avail/2026-12'), { byVol: { ana: { days: [] } } }, { merge: true }));
  await assertFails(updateDoc(doc(db, 'months/2026-12'), { 'schedule.slots.k.r': [null] }));
});

test('sessão só nasce com ficha certa para aquele voluntário', async () => {
  const db = visitante();
  await assertFails(setDoc(doc(db, 'sessions/anon1'), { vol: 'bia', key: ANA, at: 1 }));
  await assertFails(setDoc(doc(db, 'sessions/anon1'), { vol: 'ana', key: ficha('ana|0000'), at: 1 }));
  await assertFails(setDoc(doc(db, 'sessions/outro'), { vol: 'ana', key: ANA, at: 1 }));
  await assertSucceeds(setDoc(doc(db, 'sessions/anon1'), { vol: 'ana', key: ANA, at: 1 }));
});

test('voluntário logado lê a escala, mas não os dígitos', async () => {
  const db = await anaLogada();
  await assertSucceeds(getDocs(collection(db, 'volunteers')));
  await assertSucceeds(getDocs(collection(db, 'months')));
  await assertFails(getDocs(collection(db, 'volPrivate')));
  await assertFails(getDocs(collection(db, 'log')));
});

test('voluntário grava só a própria disponibilidade', async () => {
  const db = await anaLogada();
  await assertSucceeds(setDoc(doc(db, 'avail/2026-12'), { byVol: { ana: { days: ['k'] } } }, { merge: true }));
  await assertFails(setDoc(doc(db, 'avail/2026-12'), { byVol: { bia: { days: [] } } }, { merge: true }));
  await assertSucceeds(setDoc(doc(db, 'avail/2027-02'), { byVol: { ana: { days: [] } } }));
  await assertFails(setDoc(doc(db, 'avail/2027-03'), { byVol: { bia: { days: [] } } }));
});

test('voluntário só mexe em vagas de escala publicada', async () => {
  const db = await anaLogada();
  await assertSucceeds(updateDoc(doc(db, 'months/2026-12'), { 'schedule.slots.k.r': ['bia'] }));
  await assertFails(updateDoc(doc(db, 'months/2026-12'), { 'schedule.published': false }));
  await assertFails(updateDoc(doc(db, 'months/2026-12'), { closesAt: 999 }));
  await assertFails(updateDoc(doc(db, 'months/2027-01'), { 'schedule.slots.k.r': ['bia'] }));
  await assertFails(deleteDoc(doc(db, 'months/2026-12')));
});

test('se o adm muda o cadastro, a sessão antiga para de valer', async () => {
  const db = await anaLogada();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await deleteDoc(doc(ctx.firestore(), 'volKeys/' + ANA));
  });
  await assertFails(getDocs(collection(db, 'volunteers')));
});

test('adm lê e grava tudo, inclusive os dígitos', async () => {
  const db = admin();
  await assertSucceeds(getDocs(collection(db, 'volPrivate')));
  await assertSucceeds(setDoc(doc(db, 'volKeys/' + ficha('bia|9876')), { vols: ['bia'] }));
  await assertSucceeds(updateDoc(doc(db, 'months/2027-01'), { 'schedule.published': true }));
  await assertSucceeds(getDocs(collection(db, 'log')));
});

test('ninguém vira adm sem convite', async () => {
  const db = env.authenticatedContext('x1', { email: 'intruso@exemplo.com' }).firestore();
  await assertFails(setDoc(doc(db, 'admins/x1'), { email: 'intruso@exemplo.com' }));
});
