// Firebase falso: implementa só o que o app usa, em memória.
// Serve para validar os fluxos sem acesso ao Firebase real.

export const __store = { docs: {}, listeners: [], users: {}, current: null, authCbs: [], seq: 0 };

function salvar() {
  try {
    var us = {}; Object.keys(__store.users).forEach(function (e) { us[e] = { senha: __store.users[e].senha, uid: __store.users[e].uid }; });
    localStorage.setItem('__fake', JSON.stringify({ docs: __store.docs, users: us, seq: __store.seq,
      cur: __store.current ? { uid: __store.current.uid, email: __store.current.email, isAnonymous: __store.current.isAnonymous } : null }));
  } catch (e) {}
}
function fazUser(uid, email) {
  return { uid: uid, email: email, isAnonymous: false,
    delete: function () { delete __store.users[email]; setUser(null); return Promise.resolve(); } };
}
try {
  var salvo = JSON.parse(localStorage.getItem('__fake') || 'null');
  if (salvo) {
    __store.docs = salvo.docs || {}; __store.seq = salvo.seq || 0;
    Object.keys(salvo.users || {}).forEach(function (e) {
      __store.users[e] = { senha: salvo.users[e].senha, uid: salvo.users[e].uid, obj: fazUser(salvo.users[e].uid, e) };
    });
    if (salvo.cur) __store.current = salvo.cur.isAnonymous ? salvo.cur : (__store.users[salvo.cur.email] || {}).obj || null;
  }
} catch (e) {}
function key(col, id) { return col + '/' + id; }
function clone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }

function notify() {
  salvar();
  __store.listeners.forEach(function (l) {
    try { l.cb(snapFor(l.q)); } catch (e) { console.error('listener', e); }
  });
}
function docsOf(col) {
  return Object.keys(__store.docs)
    .filter(function (k) { return k.indexOf(col + '/') === 0; })
    .map(function (k) { return { id: k.slice(col.length + 1), data: __store.docs[k] }; });
}
function snapFor(q) {
  var itens = docsOf(q.col);
  if (q.orderBy) {
    itens.sort(function (a, b) {
      var x = a.data[q.orderBy] || 0, y = b.data[q.orderBy] || 0;
      return q.dir === 'desc' ? (y > x ? 1 : y < x ? -1 : 0) : (x > y ? 1 : x < y ? -1 : 0);
    });
  }
  if (q.limit) itens = itens.slice(0, q.limit);
  return {
    forEach: function (f) { itens.forEach(function (it) { f({ id: it.id, data: function () { return clone(it.data); } }); }); },
    size: itens.length
  };
}
function aplicaMerge(alvo, dados) {
  Object.keys(dados).forEach(function (k) {
    var v = dados[k];
    if (v && v.__del === true) { delete alvo[k]; return; }
    var ehMapa = v && typeof v === 'object' && !Array.isArray(v) && v.__ts !== true;
    // Firestore real: mapa VAZIO em merge substitui o que existia naquele campo.
    // Mapa preenchido faz merge campo a campo. O falso precisa imitar isso,
    // senão esconde perda de dados.
    if (ehMapa && Object.keys(v).length === 0) {
      alvo[k] = {};
    } else if (ehMapa && alvo[k] && typeof alvo[k] === 'object' && !Array.isArray(alvo[k])) {
      aplicaMerge(alvo[k], v);
    } else {
      alvo[k] = v && v.__ts === true ? Date.now() : clone(v);
    }
  });
}
function aplicaCaminhos(alvo, dados) {
  Object.keys(dados).forEach(function (caminho) {
    var partes = caminho.split('.'), o = alvo;
    for (var i = 0; i < partes.length - 1; i++) {
      if (typeof o[partes[i]] !== 'object' || o[partes[i]] === null) o[partes[i]] = {};
      o = o[partes[i]];
    }
    var v = dados[caminho];
    if (v && v.__del === true) { delete o[partes[partes.length - 1]]; return; }
    o[partes[partes.length - 1]] = v && v.__ts === true ? Date.now() : clone(v);
  });
}

/* ---- firebase-app ---- */
export function initializeApp(cfg) {
  if (!cfg || !cfg.projectId || cfg.projectId === 'COLE_AQUI') throw new Error('config inválida');
  return { cfg: cfg };
}

/* ---- firestore ---- */
export function getFirestore() { return { __fs: true }; }
export function doc(fs, col, id) { return { col: col, id: id }; }
export function collection(fs, col) { return { col: col }; }
export function query(q, ...mods) {
  var out = { col: q.col };
  mods.forEach(function (m) { Object.assign(out, m); });
  return out;
}
export function orderBy(campo, dir) { return { orderBy: campo, dir: dir || 'asc' }; }
export function limit(n) { return { limit: n }; }
export function serverTimestamp() { return { __ts: true }; }
export function deleteField() { return { __del: true }; }

export function setDoc(ref, dados, opts) {
  var k = key(ref.col, ref.id);
  if (opts && opts.merge && __store.docs[k]) aplicaMerge(__store.docs[k], dados);
  else { __store.docs[k] = {}; aplicaMerge(__store.docs[k], dados); }
  notify();
  return Promise.resolve();
}
export function updateDoc(ref, dados) {
  var k = key(ref.col, ref.id);
  if (!__store.docs[k]) return Promise.reject(Object.assign(new Error('not-found'), { code: 'not-found' }));
  aplicaCaminhos(__store.docs[k], dados);
  notify();
  return Promise.resolve();
}
export function deleteDoc(ref) {
  delete __store.docs[key(ref.col, ref.id)];
  notify();
  return Promise.resolve();
}
export function getDoc(ref) {
  var d = __store.docs[key(ref.col, ref.id)];
  return Promise.resolve({ exists: function () { return !!d; }, data: function () { return clone(d); }, id: ref.id });
}
export function onSnapshot(q, cb, errCb) {
  var l = { q: q, cb: cb, err: errCb };
  __store.listeners.push(l);
  Promise.resolve().then(function () { try { cb(snapFor(q)); } catch (e) { console.error(e); } });
  return function () { __store.listeners = __store.listeners.filter(function (x) { return x !== l; }); };
}
export function runTransaction(fs, fn) {
  var escritas = [];
  var tx = {
    get: function (ref) { return getDoc(ref); },
    set: function (ref, dados, opts) { escritas.push(function () { return setDoc(ref, dados, opts); }); },
    update: function (ref, dados) { escritas.push(function () { return updateDoc(ref, dados); }); }
  };
  return Promise.resolve(fn(tx)).then(function (r) {
    return escritas.reduce(function (p, f) { return p.then(f); }, Promise.resolve()).then(function () { return r; });
  });
}

// Lote de gravações: no Firestore real é tudo-ou-nada; aqui aplica em sequência no commit.
export function writeBatch() {
  var ops = [];
  return {
    set: function (ref, dados, opts) { ops.push(function () { return setDoc(ref, dados, opts); }); },
    update: function (ref, dados) { ops.push(function () { return updateDoc(ref, dados); }); },
    delete: function (ref) { ops.push(function () { return deleteDoc(ref); }); },
    commit: function () { return ops.reduce(function (p, f) { return p.then(f); }, Promise.resolve()); }
  };
}

/* ---- auth ---- */
export function getAuth() { return { __auth: true, get currentUser() { return __store.current; } }; }
function setUser(u) {
  __store.current = u;
  salvar();
  __store.authCbs.forEach(function (cb) { try { cb(u); } catch (e) { console.error(e); } });
}
export function onAuthStateChanged(auth, cb) {
  __store.authCbs.push(cb);
  Promise.resolve().then(function () { cb(__store.current); });
  return function () { __store.authCbs = __store.authCbs.filter(function (x) { return x !== cb; }); };
}
export function signInAnonymously() {
  var u = { uid: 'anon-' + (++__store.seq), isAnonymous: true, email: null };
  setUser(u);
  return Promise.resolve({ user: u });
}
export function createUserWithEmailAndPassword(auth, email, senha) {
  email = String(email).toLowerCase();
  if (__store.users[email]) return Promise.reject(Object.assign(new Error('existe'), { code: 'auth/email-already-in-use' }));
  if (String(senha).length < 6) return Promise.reject(Object.assign(new Error('fraca'), { code: 'auth/weak-password' }));
  var u = fazUser('u-' + (++__store.seq), email);
  __store.users[email] = { senha: senha, uid: u.uid, obj: u };
  setUser(u);
  return Promise.resolve({ user: u });
}
export function signInWithEmailAndPassword(auth, email, senha) {
  email = String(email).toLowerCase();
  var r = __store.users[email];
  if (!r || r.senha !== senha) return Promise.reject(Object.assign(new Error('cred'), { code: 'auth/invalid-credential' }));
  setUser(r.obj);
  return Promise.resolve({ user: r.obj });
}
export function signOut() { setUser(null); return Promise.resolve(); }
export function sendPasswordResetEmail(auth, email) {
  if (!__store.users[String(email).toLowerCase()]) return Promise.reject(Object.assign(new Error('nf'), { code: 'auth/user-not-found' }));
  return Promise.resolve();
}
