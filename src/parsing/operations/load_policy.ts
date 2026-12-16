/**
 * Security policy applied to `LOAD ... FROM <url | file://path>`.
 *
 * FlowQuery queries can fetch arbitrary URLs and read local files by design.
 * Hosts that run queries from untrusted authors should install a policy that
 * restricts what `LOAD` may reach, for example:
 *
 * ```ts
 * FlowQuery.setLoadPolicy({
 *     allowFiles: false,
 *     validateUrl: (url) => url.hostname === "api.example.com",
 * });
 * ```
 */
export interface LoadPolicy {
    /** URL schemes (including the trailing colon) allowed for network loads. */
    allowedSchemes?: string[];
    /** Whether `file://` sources may be read at all. */
    allowFiles?: boolean;
    /**
     * When set, `file://` sources must resolve (after following symlinks)
     * to a path inside this directory.
     */
    fileRoot?: string | null;
    /**
     * Called for every network request, including each redirect hop.
     * Return `false` (or throw) to reject the request. In browsers redirect
     * targets are not observable, so a restricted policy refuses redirects.
     */
    validateUrl?: ((url: URL, method: string) => boolean | void) | null;
}

type ResolvedLoadPolicy = Required<LoadPolicy>;

const DEFAULT_POLICY: ResolvedLoadPolicy = {
    allowedSchemes: ["http:", "https:"],
    allowFiles: true,
    fileRoot: null,
    validateUrl: null,
};

const MAX_REDIRECTS = 5;

let current: ResolvedLoadPolicy = { ...DEFAULT_POLICY };

export class LoadPolicyError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "LoadPolicyError";
    }
}

export function setLoadPolicy(policy: LoadPolicy): void {
    const schemes = policy.allowedSchemes ?? DEFAULT_POLICY.allowedSchemes;
    current = {
        allowedSchemes: schemes.map((s) => (s.endsWith(":") ? s : `${s}:`).toLowerCase()),
        allowFiles: policy.allowFiles ?? DEFAULT_POLICY.allowFiles,
        fileRoot: policy.fileRoot ?? null,
        validateUrl: policy.validateUrl ?? null,
    };
}

export function getLoadPolicy(): Readonly<ResolvedLoadPolicy> {
    return current;
}

export function resetLoadPolicy(): void {
    current = { ...DEFAULT_POLICY };
}

/** Whether network loads are narrower than the default http/https policy. */
function isRestricted(): boolean {
    return (
        current.validateUrl !== null ||
        !DEFAULT_POLICY.allowedSchemes.every((s) => current.allowedSchemes.includes(s))
    );
}

const CREDENTIAL_HEADERS = ["authorization", "cookie", "proxy-authorization"];

function stripHeaders(headers: HeadersInit | undefined, names: string[]): Record<string, string> {
    const result: Record<string, string> = {};
    new Headers(headers).forEach((value, key) => {
        if (!names.includes(key.toLowerCase())) result[key] = value;
    });
    return result;
}

/** Parses and validates a network URL against the active policy. */
export function checkUrl(source: string, method: string): URL {
    let url: URL;
    try {
        url = new URL(source);
    } catch {
        throw new LoadPolicyError(`Invalid URL: ${source}`);
    }
    if (!current.allowedSchemes.includes(url.protocol.toLowerCase())) {
        throw new LoadPolicyError(`URL scheme '${url.protocol}' is not allowed by the load policy`);
    }
    if (current.validateUrl !== null && current.validateUrl(url, method) === false) {
        throw new LoadPolicyError(`URL ${url.href} is not allowed by the load policy`);
    }
    return url;
}

/**
 * Fetches a URL. Under a restricted policy every redirect hop is re-validated
 * so a permitted host cannot bounce the request elsewhere; browsers do not
 * expose redirect targets, so there redirects are refused instead.
 */
export async function policyFetch(source: string, options: RequestInit): Promise<Response> {
    let method = (options.method || "GET").toUpperCase();
    let url = checkUrl(source, method);
    if (!isRestricted()) {
        return fetch(url.href, options);
    }
    const isNode = typeof process !== "undefined" && !!process.versions?.node;
    if (!isNode) {
        return fetch(url.href, { ...options, redirect: "error" });
    }
    let init: RequestInit = { ...options, redirect: "manual" };
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        const response = await fetch(url.href, init);
        const location = response.headers.get("location");
        if (response.status < 300 || response.status >= 400 || location === null) {
            return response;
        }
        const nextMethod =
            response.status === 303 ||
            ((response.status === 301 || response.status === 302) && method === "POST")
                ? "GET"
                : method;
        const next = checkUrl(new URL(location, url).href, nextMethod);
        // Mirror native redirect handling: never forward credentials to
        // another origin, and drop the body when switching to GET.
        const dropped = next.origin !== url.origin ? [...CREDENTIAL_HEADERS] : [];
        if (nextMethod !== method) {
            dropped.push("content-type", "content-length");
            const { body: _body, ...rest } = init;
            init = { ...rest, method: nextMethod };
        }
        if (dropped.length > 0) {
            init = { ...init, headers: stripHeaders(init.headers, dropped) };
        }
        url = next;
        method = nextMethod;
    }
    throw new LoadPolicyError(`Too many redirects while loading ${source}`);
}

/** Resolves a `file://` source to a local path permitted by the active policy. */
export function resolveFilePath(source: string): string {
    if (!current.allowFiles) {
        throw new LoadPolicyError("Loading local files is disabled by the load policy");
    }
    const filePath = source.replace(/^file:\/\//, "");
    if (current.fileRoot === null) {
        return filePath;
    }
    // Dynamic require to prevent webpack from bundling fs/path
    const req = eval("require");
    const fs = req("fs");
    const path = req("path");
    const root = fs.realpathSync(path.resolve(current.fileRoot));
    const resolved = path.resolve(root, filePath);
    const real = fs.existsSync(resolved) ? fs.realpathSync(resolved) : resolved;
    const relative = path.relative(root, real);
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw new LoadPolicyError(`File ${source} is outside the allowed file root`);
    }
    return real;
}
