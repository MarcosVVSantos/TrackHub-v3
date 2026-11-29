const service = require("../services/audioToolService");

const wrap = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (error) {
    next(error);
  }
};

module.exports = {
  saveAnalysis: wrap(async (req, res) => {
    res.json(await service.saveAnalysis(req.user.sub, req.params.id, req.params.fileId, req.body));
  }),
  confirmTempo: wrap(async (req, res) => {
    res.json(await service.confirmTempo(req.user.sub, req.params.id, req.body));
  }),
  listMarkers: wrap(async (req, res) => {
    res.json(await service.listMarkers(req.user.sub, req.params.id));
  }),
  createMarker: wrap(async (req, res) => {
    res.status(201).json(await service.createMarker(req.user.sub, req.params.id, req.body));
  }),
  updateMarker: wrap(async (req, res) => {
    res.json(await service.updateMarker(req.user.sub, req.params.id, req.params.markerId, req.body));
  }),
  deleteMarker: wrap(async (req, res) => {
    res.json(await service.deleteMarker(req.user.sub, req.params.id, req.params.markerId));
  }),
  download: wrap(async (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(await service.getDownload(req.user.sub, req.params.id, req.params.fileId));
  }),
};
