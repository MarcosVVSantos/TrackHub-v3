const { z } = require("zod");
const { isPublicStorageUrl } = require("../services/storageService");

// Validação das publicações da Comunidade.

const KINDS = ["text", "track", "collab", "event", "playlist", "milestone", "image"];
const MAX_POST_LENGTH = 1000;

const id = z.string().min(1).max(40);

const createPostSchema = z
  .object({
    kind: z.enum(KINDS, { errorMap: () => ({ message: "Tipo de publicação inválido" }) }).default("text"),
    content: z.string().trim().max(MAX_POST_LENGTH, `Publicação com no máximo ${MAX_POST_LENGTH} caracteres`).default(""),
    // Faixa: uma versão de áudio de um projeto seu (fileId) ou uma faixa pública sua (trackId).
    fileId: id.optional(),
    trackId: id.optional(),
    feedback: z.boolean().optional(),
    // Evento ou marco: o projeto citado.
    projectId: id.optional(),
    playlistId: id.optional(),
    collabTitle: z.string().trim().min(3, "Dê um título ao pedido de parceria").max(100, "Título com no máximo 100 caracteres").optional(),
    collabTags: z
      .array(z.string().trim().min(1).max(24, "Cada etiqueta com até 24 caracteres"))
      .max(5, "Use no máximo 5 etiquetas")
      .optional(),
    imageUrl: z.string().refine(isPublicStorageUrl, "Imagem inválida. Envie pelo botão Imagem.").optional(),
    repostOfId: id.optional(),
  })
  .superRefine((data, ctx) => {
    const need = (field, message) => {
      if (!data[field]) ctx.addIssue({ code: "custom", path: [field], message });
    };
    if (data.kind === "text" && !data.content && !data.repostOfId) need("content", "Escreva algo na publicação");
    if (data.kind === "track" && !data.fileId && !data.trackId) need("fileId", "Escolha a faixa ou versão");
    if (data.kind === "collab") need("collabTitle", "Dê um título ao pedido de parceria");
    if (data.kind === "event" || data.kind === "milestone") need("projectId", "Escolha o projeto");
    if (data.kind === "playlist") need("playlistId", "Escolha a playlist");
    if (data.kind === "image") need("imageUrl", "Envie a imagem");
  });

const updatePostSchema = z.object({ publicLink: z.boolean() });

const listQuerySchema = z.object({
  sort: z.enum(["rel", "rec"]).catch("rel"),
  kind: z.enum(["all", "tracks", "collab", "events", "playlists"]).catch("all"),
  tag: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[\p{L}\p{N}_]{2,30}$/u)
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(0).max(50).catch(0),
  before: z
    .string()
    .datetime({ offset: true })
    .optional()
    .catch(undefined),
});

// "#RnB e #drill" -> ["rnb", "drill"]
function extractHashtags(text = "") {
  const found = String(text).match(/#\p{L}[\p{L}\p{N}_]{1,29}/gu) || [];
  return [...new Set(found.map((tag) => tag.slice(1).toLowerCase()))].slice(0, 10);
}

module.exports = { KINDS, MAX_POST_LENGTH, createPostSchema, updatePostSchema, listQuerySchema, extractHashtags };
