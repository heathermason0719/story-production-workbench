import { mediaRunner } from './media-runner.mjs';
const runner=mediaRunner({responsibility:'audio',targetQuery:'audioTarget',promptText:'按准确已采用需求生成一段人声候选；不改变采用。',reconcileCommand:'reconcileAudioSubmission'});
export const audioExecutor=runner.executor,audioMaterials=runner.materials,prepareAudioRun=runner.prepareRun,runAudioStep=runner.runStep,reconcileAudio=runner.reconcile,prepareAudioSubmission=runner.prepareSubmission;
