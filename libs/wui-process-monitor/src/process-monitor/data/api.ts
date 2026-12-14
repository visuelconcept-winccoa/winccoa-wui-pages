// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Client for the Process Monitor backend (`/api/process-monitor`, bridged over
 * MSA vRPC to the processMonitor manager). Manager list/control + chunked ZIP
 * upload & deploy. DPL import is handled by another module, not here.
 */
import type { DeployResult, HistoryEntry, Instance, InstanceDeleteResult, LogFileInfo, LogReadFile, ManagerConfig, ManagerSpec, ManagerUpdateResult } from '../types.js';
import { withAuth } from '@visuelconcept-winccoa/wui-kit/data/auth.js';
import { clientUser } from './stores.js';

const BASE = '/api/process-monitor';
/** Raw bytes per upload chunk (base64-expanded ~1.33× on the wire). */
const CHUNK_BYTES = 256 * 1024;

/**
 * A backend failure, carrying the HTTP status so the UI can tell WHERE it broke:
 * 403 is a refused permission, 502/503 mean the webserver answered but its bridge
 * to the `processMonitor` manager is down (see `isBridgeError`).
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/**
 * True for the failures that are NOT about the request: the manager hosting the
 * MSA vRPC service is stopped, or still running the code it loaded before the last
 * backend deploy. The operator has to restart it — no retry will help.
 */
export function isBridgeError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 502 || error.status === 503);
}

/** One JSON request; every non-OK answer becomes an `ApiError` carrying its status. */
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  // The WebUI token: the backend's role guard knows who calls (withAuth of wui-kit).
  const res = await fetch(url, withAuth(init));
  // A non-JSON body (e.g. an HTML error/login page) must not surface as a
  // JSON.parse SyntaxError — the status is what the caller needs.
  const data = (await res.json().catch(() => null)) as (T & { ok?: boolean; error?: string }) | null;
  if (!res.ok || data === null || data.ok === false) {
    throw new ApiError(data?.error || `HTTP ${res.status}`, res.status);
  }
  return data;
}

function getJson<T>(url: string): Promise<T> {
  return request<T>(url);
}

/** A POST, with the connected user (`clientUser`): the manager traces every write with it. */
async function postJson<T>(url: string, body: object): Promise<T> {
  return request<T>(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, clientUser: await clientUser() })
  });
}

/** One instance per connected server (a single instance on a standalone system). */
export async function listInstances(): Promise<Instance[]> {
  const data = await getJson<{ instances: Instance[] }>(`${BASE}/managers`);
  return data.instances ?? [];
}

/**
 * Delete the node DP of a host instance whose agent no longer answers (role
 * `manage-instances`). The aggregator pings it again first and refuses when it answers, or
 * when it is its own node — the refusal comes back as an `ApiError` with its reason.
 */
export function deleteInstance(node: string): Promise<InstanceDeleteResult> {
  return postJson(`${BASE}/instance/delete`, { node });
}

/** `node` is the target node DP name (one per computer); '' / 'all' for the local/only one. */
/** `name`: the manager's executable, for the trace. A restart of the processMonitor agent itself answers `selfRestart`. */
export function controlManager(node: string, action: 'start' | 'stop' | 'restart', index: number, name = ''): Promise<{ ok: boolean; selfRestart?: boolean }> {
  return postJson(`${BASE}/manager`, { node, action, index, name });
}

export function restartAll(node: string): Promise<{ ok: boolean }> {
  return postJson(`${BASE}/restart`, { node });
}

/** Add a manager to the target node's pmon configuration (appended when `spec.index` is omitted). */
/** `warning`: applied by pmon but not written to config/progs (lost at the next project restart). */
export function addManager(node: string, spec: ManagerSpec): Promise<{ ok: boolean; warning?: string }> {
  return postJson(`${BASE}/manager/add`, { node, ...spec });
}

/**
 * Remove a manager from the target node's pmon configuration (index ≥ 1). `name` must still be
 * the entry at `index`. `stopFirst` (needs the `control` role too): stop a running manager,
 * wait for it to stop, then delete it — pmon refuses to delete a running manager.
 */
export function removeManager(
  node: string,
  index: number,
  opts: { name?: string; stopFirst?: boolean; options?: string } = {}
): Promise<{ ok: boolean; warning?: string }> {
  return postJson(`${BASE}/manager/remove`, { node, index, ...opts });
}

/**
 * Change the configuration of one pmon entry (issue 40): start mode, restart settings, options.
 * `restart` (needs the `control` role too) restarts a running manager afterwards.
 */
export function updateManager(node: string, index: number, name: string, config: ManagerConfig, restart: boolean): Promise<ManagerUpdateResult> {
  return postJson(`${BASE}/manager/update`, { node, index, name, ...config, restart });
}

/** The History tab: the operations traced by the manager, newest first. */
export async function loadHistory(): Promise<HistoryEntry[]> {
  return (await getJson<{ entries: HistoryEntry[] }>(`${BASE}/history`)).entries ?? [];
}

/** An export of log files the page made: traced by the manager. */
export function logsExported(detail: { host: string; files: string[]; kind: string; format: string; mergeBak: boolean }): Promise<{ ok: boolean }> {
  return postJson(`${BASE}/logs/exported`, detail);
}

/** The log files of one node (`node` = its node DP; '' for the local one). */
export async function listLogs(node: string): Promise<LogFileInfo[]> {
  const data = await getJson<{ files: LogFileInfo[] }>(`${BASE}/logs?node=${encodeURIComponent(node)}`);
  return data.files ?? [];
}

/**
 * Read some log files of one node in ONE request (the live tail polls this, never one
 * request per file: the webserver is HTTP/1.1, a browser opens 6 connections per server).
 * `fromOffset[name]` continues a file where the last read ended; `maxLines` 0 = whole file.
 */
export async function readLogs(
  node: string,
  req: { files: string[]; fromOffset?: Record<string, number>; maxLines: number; mergeBak: boolean }
): Promise<LogReadFile[]> {
  const data = await postJson<{ files: LogReadFile[] }>(`${BASE}/logs/read`, { node, ...req });
  return data.files ?? [];
}

/** The whole files (raw export), `.bak` merged or not. */
export async function exportLogs(node: string, files: string[], mergeBak: boolean): Promise<LogReadFile[]> {
  const data = await postJson<{ files: LogReadFile[] }>(`${BASE}/logs/export`, { node, files, mergeBak });
  return data.files ?? [];
}

/** Sub-batch size for stack-safe base64 (each byte 0–255 maps 1:1 to a code point). */
const B64_SUB = 32_768;

/** Base64-encode a byte array without blowing the call stack on large chunks. */
function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += B64_SUB) {
    binary += String.fromCodePoint(...bytes.subarray(i, i + B64_SUB));
  }
  return btoa(binary);
}

/** Upload a ZIP in chunks then deploy it (optional folder purge + restart). */
export async function deployZip(
  file: File,
  opts: { clearFolders: string[]; restart: boolean; target?: string; onProgress?: (fraction: number) => void }
): Promise<DeployResult> {
  const { uploadId } = await postJson<{ uploadId: string }>(`${BASE}/upload/init`, { fileName: file.name });
  let offset = 0;
  while (offset < file.size) {
    const slice = file.slice(offset, offset + CHUNK_BYTES);
    const bytes = new Uint8Array(await slice.arrayBuffer());
    await postJson(`${BASE}/upload/chunk`, { uploadId, data: toBase64(bytes) });
    offset += bytes.length;
    opts.onProgress?.(file.size > 0 ? offset / file.size : 1);
  }
  return postJson<DeployResult>(`${BASE}/upload/finalize`, {
    uploadId,
    clearFolders: opts.clearFolders,
    restart: opts.restart,
    target: opts.target ?? 'all'
  });
}
