// Keep the existing browser entry. These views have separate sources and are
// wired together by the shell, so the production desk need not import Tiptap.
export * from './rich-editor.js';
export {createFilmMap} from './studio-film-map.js';
export {projectTitle,screenplaySource} from './studio-film-model.js';
export {renderShotFocus} from './studio-shot-focus.js';
