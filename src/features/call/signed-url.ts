const SARVAM_RUNTIME_BASE = "https://apps.sarvam.ai/api/app-runtime";
const FORWARDED_QUERY_FIELDS = ["interaction_type", "version"] as const;

export type SarvamIds = Readonly<{ orgId: string; workspaceId: string; appId: string }>;
export type RouteIds = Readonly<{ org: string; ws: string; app: string }>;

/** Sarvam's call-link URL, or null when the request is for an app that is not ours. */
export function buildUpstreamUrl(
  route: RouteIds,
  query: URLSearchParams,
  ours: SarvamIds,
): string | null {
  const isOurs =
    route.org === ours.orgId && route.ws === ours.workspaceId && route.app === ours.appId;
  if (!isOurs) return null;

  const forwarded = new URLSearchParams(
    FORWARDED_QUERY_FIELDS.flatMap((field) => {
      const value = query.get(field);
      return value === null ? [] : [[field, value]];
    }),
  ).toString();
  const path = `orgs/${ours.orgId}/workspaces/${ours.workspaceId}/apps/${ours.appId}/url`;
  return `${SARVAM_RUNTIME_BASE}/${path}${forwarded ? `?${forwarded}` : ""}`;
}
