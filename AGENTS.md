# Driving Lab releases

Before packaging a new Sites release, set `RELEASE_VERSION` in `src/release.js` to the next Sites version number. Check the saved version number after saving. Track records persist between releases.

This private checkout contains development sources in src. Run npm ci and npm test before packaging. Only the generated out directory is for hosting. Keep the explicit release asset list and exclude source maps, raw models and recordings.
