const { test, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const app = require("../src/app");
const prisma = require("../src/lib/prisma");
const { signAccessToken } = require("../src/utils/jwt");

// Comunidade nova contra o banco de teste.
const unique = Date.now();
const users = {};
const auth = (who) => ({ Authorization: `Bearer ${users[who].token}` });
const tag = `teste${unique}`.slice(0, 28);
let post;

async function makeUser(key, city) {
  const user = await prisma.user.create({
    data: { email: `co-${key}-${unique}@trackhub.local`, username: `co_${key}_${unique}`, name: `Co ${key}`, passwordHash: "x", city },
  });
  users[key] = { ...user, token: signAccessToken({ sub: user.id, email: user.email }) };
}

before(async () => {
  await makeUser("ana", "Itapevi – SP");
  await makeUser("bia", "Itapevi");
});

after(async () => {
  const ids = Object.values(users).map((u) => u.id);
  const posts = await prisma.socialPost.findMany({ where: { authorId: { in: ids } }, select: { id: true } });
  const postIds = posts.map((p) => p.id);
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.socialPostInterest.deleteMany({ where: { postId: { in: postIds } } });
  await prisma.socialPostComment.deleteMany({ where: { postId: { in: postIds } } });
  await prisma.socialPostLike.deleteMany({ where: { postId: { in: postIds } } });
  await prisma.socialPostSave.deleteMany({ where: { postId: { in: postIds } } });
  await prisma.socialPost.deleteMany({ where: { id: { in: postIds } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

test("cria pedido de parceria com link curto e hashtags", async () => {
  const res = await request(app)
    .post("/community")
    .set(auth("ana"))
    .send({ kind: "collab", content: `Beat pronto, só falta voz #${tag}`, collabTitle: "Procuro voz para drill", collabTags: ["Drill", "140 BPM"] });
  assert.strictEqual(res.status, 201, res.body.message);
  assert.match(res.body.shortId, /^[a-z0-9]{8}$/);
  assert.deepStrictEqual(res.body.collabTags, ["Drill", "140 BPM"]);
  post = res.body;
});

test("aparece em Relevantes (com motivo) e em Mais recentes", async () => {
  const rel = await request(app).get("/community?sort=rel&kind=collab").set(auth("bia"));
  assert.strictEqual(rel.status, 200);
  const item = rel.body.items.find((p) => p.id === post.id);
  assert.ok(item, "post deveria aparecer");
  assert.strictEqual(item.reason.label, "Pedido de parceria perto de você");

  const rec = await request(app).get(`/community?sort=rec&tag=${tag}`).set(auth("bia"));
  assert.strictEqual(rec.body.items[0].id, post.id);

  const filtrado = await request(app).get("/community?sort=rec&kind=events").set(auth("bia"));
  assert.ok(!filtrado.body.items.some((p) => p.id === post.id));
});

test("Em alta conta as hashtags da semana", async () => {
  const res = await request(app).get("/community/sidebar").set(auth("bia"));
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.trending.some((t) => t.tag === tag));
});

test("quero participar avisa a autora uma vez só", async () => {
  await request(app).post(`/community/posts/${post.id}/interest`).set(auth("bia")).expect(200);
  await request(app).post(`/community/posts/${post.id}/interest`).set(auth("bia")).expect(200);
  const avisos = await prisma.notification.count({ where: { userId: users.ana.id, type: "collab_interest" } });
  assert.strictEqual(avisos, 1);
});

test("comentar e compartilhar somam nos contadores", async () => {
  await request(app).post(`/feed/social/${post.id}/comment`).set(auth("bia")).send({ content: "Me manda o beat!" }).expect(201);
  const share = await request(app).post(`/community/posts/${post.id}/share`).set(auth("bia"));
  assert.strictEqual(share.body.shareCount, 1);
});

test("link público abre sem login; fechado pede conta", async () => {
  const aberto = await request(app).get(`/public/posts/${post.shortId}`);
  assert.strictEqual(aberto.status, 200);
  assert.strictEqual(aberto.body.counts.comments, 1);
  assert.ok(!JSON.stringify(aberto.body).includes("passwordHash"));
  assert.ok(!JSON.stringify(aberto.body).includes("@trackhub.local"), "não vaza e-mail");

  const outro = await request(app).patch(`/community/posts/${post.id}`).set(auth("bia")).send({ publicLink: false });
  assert.strictEqual(outro.status, 403);
  await request(app).patch(`/community/posts/${post.id}`).set(auth("ana")).send({ publicLink: false }).expect(200);

  const fechado = await request(app).get(`/public/posts/${post.shortId}`);
  assert.strictEqual(fechado.status, 403);
  assert.strictEqual(fechado.body.code, "LOGIN_REQUIRED");
  const logado = await request(app).get(`/public/posts/${post.shortId}`).set(auth("bia"));
  assert.strictEqual(logado.status, 200);
});

test("só a autora apaga, e o post some", async () => {
  await request(app).delete(`/community/posts/${post.id}`).set(auth("bia")).expect(403);
  await request(app).delete(`/community/posts/${post.id}`).set(auth("ana")).expect(200);
  await request(app).get(`/public/posts/${post.shortId}`).set(auth("bia")).expect(404);
});
