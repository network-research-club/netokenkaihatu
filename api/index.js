// Vercel invokes Express per request; never start a persistent listener here.
// The root build compiles the API and its shared workspace dependency.
export { default } from '../apps/api/dist/app.js';
