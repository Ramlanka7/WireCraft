/**
 * P1 — OpenAPI 3.x import.
 *
 * Opens a native file dialog, reads a JSON or YAML spec file, then
 * generates one Collection plus one SavedRequest per path × method.
 *
 * YAML is handled by js-yaml (already a dependency).
 * Only HTTP methods GET / POST / PUT / PATCH / DELETE are imported.
 */
import type { Collection, SavedRequest } from '../../../shared/contracts/ipc.js';
export declare const importOpenApi: () => Promise<{
    collection: Collection;
    requests: SavedRequest[];
} | null>;
