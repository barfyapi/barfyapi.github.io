// Barf Yapı: yeni kayıt girilince diğer kişinin telefonuna bildirim gönderir.
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');

initializeApp();

exports.veriGirdi = onDocumentCreated({ document: 'expenses/{id}', region: 'europe-west1' }, async (event) => {
  const d = event.data && event.data.data();
  if (!d) return;
  const db = getFirestore();
  const users = await db.collection('users').get();
  const tokens = [], owner = {};
  users.forEach(u => {
    if (u.id === d.by) return; // kaydı giren kişiye gönderme
    for (const t of u.get('tokens') || []) { tokens.push(t); owner[t] = u.id; }
  });
  if (!tokens.length) return;
  const res = await getMessaging().sendEachForMulticast({
    tokens,
    notification: { title: 'Barf Yapı', body: 'Barf Yapı veri girdi' },
    webpush: {
      notification: { icon: 'https://barfyapi.github.io/icons/icon-192.png', tag: 'barf-yeni-kayit', renotify: true },
      fcmOptions: { link: 'https://barfyapi.github.io/' }
    }
  });
  // Geçersiz olmuş (uygulaması silinmiş vb.) telefonları listeden çıkar
  const dead = [];
  res.responses.forEach((r, i) => {
    const c = (r.error && r.error.code) || '';
    if (!r.success && /not-registered|invalid-registration-token|invalid-argument/.test(c)) dead.push(tokens[i]);
  });
  await Promise.all(dead.map(t => db.doc('users/' + owner[t]).update({ tokens: FieldValue.arrayRemove(t) }).catch(() => {})));
});
