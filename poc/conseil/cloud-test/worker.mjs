import {routeMobilePairing} from "./mobile-pairing.mjs";
import previous from "./fixture-worker.mjs";
import {routePrivatePreview} from "./private-preview-store.mjs";
export {PrivatePreviewStore} from "./private-preview-store.mjs";
export {CouncilLedger,PrivateAttachmentProbe} from "./fixture-worker.mjs";
export default {async fetch(req,e){return routeMobilePairing(req,e)??(await routePrivatePreview(req,e))??previous.fetch(req,e);}};
