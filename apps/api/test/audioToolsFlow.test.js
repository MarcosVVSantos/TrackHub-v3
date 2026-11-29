const { test, before, after } = require("node:test");
const assert = require("node:assert");
const request = require("supertest");
const app = require("../src/app");
const prisma = require("../src/lib/prisma");
const { signAccessToken } = require("../src/utils/jwt");

// Ferramentas de áudio contra o banco de teste.
const unique = Date.now();
const users = {};
const auth = (who) => ({ Authorization: `Bearer ${users[who].token}` });
let project;
let file;

async function makeUser(key) {
  const user = await prisma.user.create({
    data: { email: `au-${key}-${unique}@trackhub.local`, username: `au_${key}_${unique}`, name: `Au ${key}`, passwordHash: "x" },
  });
  users[key] = { ...user, token: signAccessToken({ sub: user.id, email: user.email }) };
}

before(async () => {
  await makeUser("ana");
  await makeUser("leo");
  await makeUser("fora");
  project = await prisma.project.create({
    data: {
      name: "Noite em SP",
      status: "production",
      order: 1,
      tags: [],
      ownerId: users.ana.id,
      members: {
        create: [
          { inviteEmail: "owner", role: "owner", status: "accepted", userId: users.ana.id, invitedById: users.ana.id },
          { inviteEmail: users.leo.email, role: "viewer", status: "accepted", userId: users.leo.id, invitedById: users.ana.id },
        ],
      },
    },
  });
  file = await prisma.fileAsset.create({
    data: {
      projectId: project.id,
      uploaderId: users.ana.id,
      name: "mix.mp3",
      type: "audio/mpeg",
      url: "https://cdn.test/mix.mp3",
      storageKey: "mix.mp3",
      durationSec: 200,
      versions: { create: { version: "v3", authorId: users.ana.id } },
    },
  });
});

after(async () => {
  const ids = Object.values(users).map((u) => u.id);
  if (project) {
    await prisma.fileComment.deleteMany({ where: { file: { projectId: project.id } } });
    await prisma.fileVersion.deleteMany({ where: { file: { projectId: project.id } } });
    await prisma.fileAsset.deleteMany({ where: { projectId: project.id } });
    await prisma.projectMarker.deleteMany({ where: { projectId: project.id } });
    await prisma.projectMember.deleteMany({ where: { projectId: project.id } });
    await prisma.project.delete({ where: { id: project.id } });
  }
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

test("análise de versão: editor salva e o projeto adota a estimativa", async () => {
  const negado = await request(app).patch(`/projects/${project.id}/files/${file.id}/analysis`).set(auth("leo")).send({ bpm: 94 });
  assert.strictEqual(negado.status, 403);
  const res = await request(app)
    .patch(`/projects/${project.id}/files/${file.id}/analysis`)
    .set(auth("ana"))
    .send({ bpm: 94.2, key: "Lá menor", lufs: -14.3, truePeak: -1.2, adopt: true });
  assert.strictEqual(res.status, 200, res.body.message);
  assert.strictEqual(res.body.lufs, -14.3);
  const p = await prisma.project.findUnique({ where: { id: project.id } });
  assert.strictEqual(p.bpm, 94);
  assert.strictEqual(p.musicalKey, "Lá menor");
  assert.strictEqual(p.tempoConfirmed, false);
});

test("confirmar andamento vale para o projeto todo", async () => {
  const res = await request(app).put(`/projects/${project.id}/tempo`).set(auth("ana")).send({ bpm: 188, key: "Lá menor" });
  assert.strictEqual(res.status, 200, res.body.message);
  assert.strictEqual(res.body.tempoConfirmed, true);
  const ruim = await request(app).put(`/projects/${project.id}/tempo`).set(auth("ana")).send({ bpm: 500 });
  assert.strictEqual(ruim.status, 400);
});

test("marcadores aparecem no projeto e respeitam papéis", async () => {
  const criado = await request(app).post(`/projects/${project.id}/markers`).set(auth("ana")).send({ name: "Refrão", startSec: 47, endSec: 78 });
  assert.strictEqual(criado.status, 201, criado.body.message);
  const negado = await request(app).post(`/projects/${project.id}/markers`).set(auth("leo")).send({ name: "x", startSec: 1, endSec: 2 });
  assert.strictEqual(negado.status, 403);
  const proj = await request(app).get(`/projects/${project.id}`).set(auth("leo"));
  assert.strictEqual(proj.status, 200);
  assert.deepStrictEqual(proj.body.markers.map((m) => m.name), ["Refrão"]);
  const ed = await request(app).patch(`/projects/${project.id}/markers/${criado.body.id}`).set(auth("ana")).send({ name: "Refrão 1" });
  assert.strictEqual(ed.body.name, "Refrão 1");
  const del = await request(app).delete(`/projects/${project.id}/markers/${criado.body.id}`).set(auth("ana"));
  assert.strictEqual(del.status, 200);
});

test("comentário de trecho guarda início e fim", async () => {
  const res = await request(app)
    .post(`/projects/${project.id}/files/${file.id}/comments`)
    .set(auth("leo"))
    .send({ content: "Esse refrão tá alto", atSeconds: 47, endSeconds: 78 });
  assert.strictEqual(res.status, 201, res.body.message);
  assert.strictEqual(res.body.endSeconds, 78);
  const ruim = await request(app)
    .post(`/projects/${project.id}/files/${file.id}/comments`)
    .set(auth("leo"))
    .send({ content: "x", atSeconds: 50, endSeconds: 40 });
  assert.strictEqual(ruim.status, 400);
});

test("download: membro recebe link, quem é de fora não", async () => {
  const res = await request(app).get(`/projects/${project.id}/files/${file.id}/download`).set(auth("leo"));
  assert.strictEqual(res.status, 200, res.body.message);
  assert.strictEqual(res.body.filename, "Noite em SP - v3.mp3");
  assert.ok(res.body.url);
  const fora = await request(app).get(`/projects/${project.id}/files/${file.id}/download`).set(auth("fora"));
  assert.strictEqual(fora.status, 403);
});
