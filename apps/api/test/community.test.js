const path = require("path");

// Banco falso: regras da Comunidade nova sem precisar de Postgres.
let db;
function reset() {
  db = {
    projects: {
      ev: { id: "ev", kind: "event", archivedAt: null, ownerId: "ana", status: "idea", eventInfo: { published: false } },
      evpub: { id: "evpub", kind: "event", archivedAt: null, ownerId: "ana", status: "idea", eventInfo: { published: true } },
      faixa: { id: "faixa", kind: "track", archivedAt: null, ownerId: "ana", status: "production" },
      pronta: { id: "pronta", kind: "track", archivedAt: null, ownerId: "ana", status: "finished" },
    },
    files: { f1: { type: "audio/mpeg", projectId: "faixa", project: { kind: "track", archivedAt: null } } },
    members: [{ projectId: "faixa", userId: "leitor", status: "accepted", role: "viewer" }],
    posts: {
      p1: { id: "p1", authorId: "ana", publicLink: false, shortId: "abcd2345", kind: "collab", collabTitle: "Voz para drill" },
    },
    interests: [],
  };
}

const fakePrisma = {
  project: { findUnique: async ({ where }) => db.projects[where.id] || null },
  projectMember: {
    findFirst: async ({ where }) => db.members.find((m) => m.projectId === where.projectId && m.userId === where.userId && m.status === where.status) || null,
  },
  fileAsset: { findUnique: async ({ where }) => db.files[where.id] || null },
  track: { findFirst: async () => null },
  playlist: { findUnique: async () => ({ creatorId: "outra", isPublic: true }) },
  socialPost: {
    findUnique: async ({ where }) =>
      where.id ? db.posts[where.id] || null : Object.values(db.posts).find((p) => p.shortId === where.shortId) || null,
  },
  socialPostInterest: {
    findUnique: async () => null,
    create: async ({ data }) => db.interests.push(data),
  },
  user: { findUnique: async () => ({ name: "Bia", username: "bia" }) },
  notification: { create: async ({ data }) => data },
};
require.cache[require.resolve(path.join(__dirname, "../src/lib/prisma"))] = { exports: fakePrisma };

const { test, beforeEach } = require("node:test");
const assert = require("node:assert");
const service = require("../src/services/communityService");
const { createPostSchema, extractHashtags, listQuerySchema } = require("../src/utils/communityInput");

beforeEach(reset);

const rejects = (promise, status, pattern) =>
  assert.rejects(promise, (err) => err.status === status && (!pattern || pattern.test(err.message)));

// ---------- Ordem "Relevantes" ----------

const ctx = { following: new Set(["seguida"]), genres: new Set(["r&b"]), genreLabels: new Map([["r&b", "R&B"]]), city: "itapevi", cityLabel: "Itapevi" };
const post = (over = {}) => ({
  authorId: "x",
  kind: "text",
  createdAt: new Date(),
  shareCount: 0,
  hashtags: [],
  author: { city: "" },
  project: null,
  _count: { likes: 0, comments: 0, saves: 0 },
  ...over,
});

test("conversa pesa mais que curtida", () => {
  const curtidas = post({ _count: { likes: 6, comments: 0, saves: 0 } });
  const conversa = post({ _count: { likes: 0, comments: 3, saves: 0 } }); // 3 comentários = 9 pontos
  assert.ok(service.scorePost(conversa, ctx) > service.scorePost(curtidas, ctx));
});

test("quem você segue, gênero e cidade dão empurrão", () => {
  const base = service.scorePost(post(), ctx);
  assert.ok(service.scorePost(post({ authorId: "seguida" }), ctx) > base);
  assert.ok(service.scorePost(post({ hashtags: ["r&b"] }), ctx) > base);
  assert.ok(service.scorePost(post({ author: { city: "Itapevi" } }), ctx) > base);
});

test("tudo perde força com o tempo", () => {
  const novo = post({ _count: { likes: 10, comments: 0, saves: 0 } });
  const velho = post({ _count: { likes: 10, comments: 0, saves: 0 }, createdAt: new Date(Date.now() - 3 * 86400000) });
  assert.ok(service.scorePost(novo, ctx) > service.scorePost(velho, ctx));
});

test("cada post diz por que apareceu", () => {
  assert.strictEqual(service.reasonOf(post({ kind: "collab", author: { city: "Itapevi" } }), ctx).label, "Pedido de parceria perto de você");
  assert.strictEqual(service.reasonOf(post({ authorId: "seguida" }), ctx).label, "De quem você segue");
  assert.strictEqual(service.reasonOf(post({ hashtags: ["r&b"] }), ctx).label, "Combina com o R&B dos seus projetos");
  assert.strictEqual(service.reasonOf(post({ shareCount: 41 }), ctx).label, "Em alta esta semana");
});

// ---------- Validação ----------

test("cada tipo exige o que precisa", () => {
  assert.throws(() => createPostSchema.parse({ kind: "text", content: "" }), /Escreva algo/);
  assert.throws(() => createPostSchema.parse({ kind: "track", content: "oi" }), /faixa ou versão/);
  assert.throws(() => createPostSchema.parse({ kind: "collab", content: "oi" }), /título/);
  assert.throws(() => createPostSchema.parse({ kind: "image", content: "oi", imageUrl: "https://rastreador.example/x.png" }), /Imagem inválida/);
  assert.throws(() => createPostSchema.parse({ kind: "collab", collabTitle: "Voz", collabTags: ["a", "b", "c", "d", "e", "f"] }), /5 etiquetas/);
  assert.throws(() => createPostSchema.parse({ kind: "text", content: "x".repeat(1001) }), /1000/);
});

test("hashtags viram minúsculas, sem repetir", () => {
  assert.deepStrictEqual(extractHashtags("Bora #RnB #rnb e #BatalhaDeMCs! #a"), ["rnb", "batalhademcs"]);
});

test("filtros inválidos voltam ao padrão em vez de quebrar", () => {
  const q = listQuerySchema.parse({ sort: "hack", kind: "x", tag: "<script>", page: "-3" });
  assert.deepStrictEqual({ sort: q.sort, kind: q.kind, tag: q.tag, page: q.page }, { sort: "rel", kind: "all", tag: undefined, page: 0 });
});

// ---------- Permissões ----------

test("evento só é divulgado depois de publicado, e só por quem edita", async () => {
  await rejects(service.createPost("ana", { kind: "event", content: "Vem!", projectId: "ev" }), 400, /Publique/);
  await rejects(service.createPost("estranho", { kind: "event", content: "Vem!", projectId: "evpub" }), 404);
});

test("versão de áudio: só de projeto em que você edita", async () => {
  await rejects(service.createPost("leitor", { kind: "track", content: "ouçam", fileId: "f1" }), 404);
  await rejects(service.createPost("estranho", { kind: "track", content: "ouçam", fileId: "f1" }), 404);
});

test("marco: só a dona, e só faixa finalizada", async () => {
  await rejects(service.createPost("ana", { kind: "milestone", content: "Fechou!", projectId: "faixa" }), 400, /finalizadas/);
  await rejects(service.createPost("outra", { kind: "milestone", content: "Fechou!", projectId: "pronta" }), 404);
});

test("playlist de outra pessoa não pode ser divulgada como sua", async () => {
  await rejects(service.createPost("ana", { kind: "playlist", content: "ouçam", playlistId: "pl" }), 404);
});

test("só quem publicou edita ou apaga", async () => {
  await rejects(service.updatePost("bia", "p1", { publicLink: true }), 403);
  await rejects(service.deletePost("bia", "p1"), 403);
  await rejects(service.deletePost("bia", "nao-existe"), 404);
});

test("link só para quem tem conta: sem login pede para entrar", async () => {
  await assert.rejects(service.getPublicPost("abcd2345", undefined), (err) => err.status === 403 && err.code === "LOGIN_REQUIRED");
  await rejects(service.getPublicPost("../../etc", undefined), 404);
  await rejects(service.getPostAudioUrl("abcd2345", undefined), 404);
});

test("quero participar: avisa a autora uma vez, e não vale no próprio pedido", async () => {
  await rejects(service.interest("ana", "p1"), 400);
  const result = await service.interest("bia", "p1");
  assert.strictEqual(result.interested, true);
  assert.strictEqual(db.interests.length, 1);
});

test("código do link é curto e sem caracteres ambíguos", () => {
  for (let i = 0; i < 50; i += 1) assert.match(service.newShortId(), /^[a-km-np-z2-9]{8}$/);
});
