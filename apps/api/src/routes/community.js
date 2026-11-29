const express = require("express");
const authenticate = require("../middleware/auth");
const { rateLimit } = require("../middleware/rateLimit");
const controller = require("../controllers/communityController");

// Comunidade (logado). Curtir, comentar e salvar continuam em /feed/social/:id/...
const router = express.Router();
router.use(authenticate);

const perUser = (name, windowMs, max, message) =>
  rateLimit({ windowMs, max, keyGenerator: (req) => `${name}:${req.user?.sub || req.ip}`, message });

const postLimiter = perUser("post", 60 * 60 * 1000, 20, "Muitas publicações em pouco tempo. Espere um pouco.");
const imageLimiter = perUser("post-image", 60 * 60 * 1000, 20, "Muitas imagens enviadas em pouco tempo. Espere um pouco.");
const interestLimiter = perUser("interest", 60 * 60 * 1000, 30, "Muitos pedidos em pouco tempo. Espere um pouco.");
// Compartilhar só soma um contador; o limite evita inflar o número de propósito.
const shareLimiter = perUser("share", 60 * 60 * 1000, 60, "Muitos compartilhamentos em pouco tempo.");

router.get("/", controller.list);
router.get("/new-count", controller.countNew);
router.get("/sidebar", controller.sidebar);
router.get("/shareables", controller.shareables);
router.post("/", postLimiter, controller.create);
router.post("/image", imageLimiter, controller.imageUpload, controller.uploadImage);
router.patch("/posts/:id", controller.update);
router.delete("/posts/:id", controller.remove);
router.post("/posts/:id/share", shareLimiter, controller.share);
router.post("/posts/:id/interest", interestLimiter, controller.interest);

module.exports = router;
