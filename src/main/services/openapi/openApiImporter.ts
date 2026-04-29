/**
 * P1 — OpenAPI 3.x import.
 *
 * Opens a native file dialog, reads a JSON or YAML spec file, then
 * generates one Collection plus one SavedRequest per path × method.
 *
 * YAML is handled by js-yaml (already a dependency).
 * Only HTTP methods GET / POST / PUT / PATCH / DELETE are imported.
 */

import { dialog } from 'electron';
import { readFile } from 'node:fs/promises';
import yaml from 'js-yaml';
import type {
  Collection,
  ExecuteRequestInput,
  HttpMethod,
  KeyValueRow,
  SavedRequest,
} from '../../../shared/contracts/ipc.js';
import { saveRequest, createCollection } from '../db/requestRepository.js';

const SUPPORTED_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

const uid = () => `row-${Math.random().toString(36).slice(2)}`;

interface OaParameter {
  in: 'query' | 'header' | 'path' | 'cookie';
  name: string;
  required?: boolean;
  schema?: { type?: string };
  description?: string;
}

interface OaRequestBody {
  content?: Record<
    string,
    { schema?: unknown; example?: unknown }
  >;
}

interface OaOperation {
  summary?: string;
  operationId?: string;
  parameters?: OaParameter[];
  requestBody?: OaRequestBody;
}

interface OaPathItem {
  parameters?: OaParameter[];
  [method: string]: OaOperation[] | OaOperation | OaParameter[] | undefined;
}

interface OaSpec {
  info?: { title?: string };
  servers?: Array<{ url: string }>;
  paths?: Record<string, OaPathItem>;
}

const buildPlaceholder = (param: OaParameter): string =>
  `{{${param.name}}}`;

export const importOpenApi = async (): Promise<{
  collection: Collection;
  requests: SavedRequest[];
} | null> => {
  const { canceled, filePaths } = await dialog.showOpenDialog({
    title: 'Import OpenAPI spec',
    filters: [
      { name: 'OpenAPI / Swagger', extensions: ['json', 'yaml', 'yml'] },
      { name: 'All files', extensions: ['*'] },
    ],
    properties: ['openFile'],
  });

  if (canceled || !filePaths[0]) return null;

  const raw = await readFile(filePaths[0], 'utf8');
  let spec: OaSpec;
  try {
    spec = (filePaths[0].endsWith('.json') ? JSON.parse(raw) : yaml.load(raw)) as OaSpec;
  } catch {
    throw new Error('Could not parse the selected file. Make sure it is valid JSON or YAML.');
  }

  const baseUrl = spec.servers?.[0]?.url?.replace(/\/$/, '') ?? '';
  const title = spec.info?.title ?? 'Imported API';

  // Create a collection first
  const collection = createCollection(title);
  const requests: SavedRequest[] = [];

  for (const [pathTemplate, pathItem] of Object.entries(spec.paths ?? {})) {
    const pathParameters = Array.isArray(pathItem.parameters) ? pathItem.parameters : [];
    for (const [rawMethod, operation] of Object.entries(pathItem)) {
      if (rawMethod === 'parameters') continue;
      const method = rawMethod.toUpperCase() as HttpMethod;
      if (!SUPPORTED_METHODS.includes(method)) continue;

      const op = operation as OaOperation;
      const name = op.summary ?? op.operationId ?? `${method} ${pathTemplate}`;

      const queryParams: KeyValueRow[] = [];
      const headers: KeyValueRow[] = [];

      for (const param of [...pathParameters, ...(op.parameters ?? [])]) {
        if (param.in === 'query') {
          queryParams.push({
            id: uid(),
            key: param.name,
            value: buildPlaceholder(param),
            enabled: false,
          });
        } else if (param.in === 'header') {
          headers.push({
            id: uid(),
            key: param.name,
            value: buildPlaceholder(param),
            enabled: false,
          });
        }
      }

      // Detect body type from requestBody content
      let bodyType: ExecuteRequestInput['bodyType'] = 'none';
      let body = '';
      if (op.requestBody?.content) {
        const ct = Object.keys(op.requestBody.content)[0] ?? '';
        if (ct.includes('json')) {
          bodyType = 'json';
          const example = op.requestBody.content[ct]?.example;
          body = example !== undefined ? JSON.stringify(example, null, 2) : '{}';
        } else if (ct.includes('form')) {
          bodyType = 'form';
        } else if (ct.includes('multipart')) {
          bodyType = 'multipart';
        }
      }

      // Resolve path params in URL
      const url = `${baseUrl}${pathTemplate.replace(/\{(\w+)\}/g, '{{$1}}')}`;

      const request: Omit<ExecuteRequestInput, 'requestId'> = {
        method,
        url,
        headers: [{ id: uid(), key: 'Accept', value: 'application/json', enabled: true }, ...headers],
        queryParams,
        auth: { type: 'none' },
        bodyType,
        body,
        formFields: [],
        timeoutMs: 30_000,
      };

      const saved = saveRequest({ name, collectionId: collection.id, request });
      requests.push(saved);
    }
  }

  return { collection, requests };
};
