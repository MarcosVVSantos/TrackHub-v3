const multer = require("multer");
const communityService = require("../services/communityService");
const storage = require("../services/storageService");
const { validateImage } = require("../utils/fileType");

const handle = (fn, status = 200) => async (req, res, next) => {
  try {
    res.status(status).json(await fn(req));
  } catch (error) {
    next(error);
  }
};

// Imagem da publicação: até 5 MB, PNG ou JPG (o tipo real é conferido pelos bytes do arquivo).
const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single("image");

async function uploadImage(req, res, next) {
  try {
    const type = validateImage(req.file);
    const { url } = await storage.uploadFile(req.file.buffer, { mime: type.mime, ext: type.ext });
    res.status(201).json({ imageUrl: url });
  } catch (error) {
    next(error);
  }
}

async function streamAudio(req, res, next) {
  try {
    const url = await communityService.getPostAudioUrl(req.params.shortId, req.user?.sub);
    res.set("Cache-Control", "no-store");
    // ?format=json: o site toca pelo link assinado (evita problema de CORS com redirecionamento).
    if (req.query.format === "json") return res.json({ url });
    return res.redirect(url);
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  list: handle((req) => communityService.listCommunity(req.user.sub, req.query)),
  countNew: handle((req) => communityService.countNew(req.user.sub, req.query.since)),
  sidebar: handle((req) => communityService.sidebar(req.user.sub)),
  shareables: handle((req) => communityService.shareables(req.user.sub)),
  create: handle((req) => communityService.createPost(req.user.sub, req.body), 201),
  update: handle((req) => communityService.updatePost(req.user.sub, req.params.id, req.body)),
  remove: handle((req) => communityService.deletePost(req.user.sub, req.params.id)),
  share: handle((req) => communityService.sharePost(req.params.id)),
  interest: handle((req) => communityService.interest(req.user.sub, req.params.id)),
  getPublic: handle((req) => communityService.getPublicPost(req.params.shortId, req.user?.sub)),
  imageUpload,
  uploadImage,
  streamAudio,
};
