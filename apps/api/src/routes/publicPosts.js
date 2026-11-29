const express = require("express");
const optionalAuth = require("../middleware/optionalAuth");
const { rateLimit } = require("../middleware/rateLimit");
const controller = require("../controllers/communityController");

// Página aberta de uma publicação (/p/<código> no site).
const router = express.Router();

const readLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => `public-post:${req.ip}`,
  message: "Muitas visitas em pouco tempo. Espere um minuto.",
});

router.get("/:shortId", readLimiter, optionalAuth, controller.getPublic);
router.get("/:shortId/audio", readLimiter, optionalAuth, controller.streamAudio);

module.exports = router;
